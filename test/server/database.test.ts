import { logs, tempDir } from './setup.ts'

import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { beforeEach, describe, test } from 'node:test'
import type { TestContext } from 'node:test'

import { App } from '../../lib/app.ts'
import { config } from '../../lib/config.ts'
import { Database } from '../../lib/database.ts'
import { ServerRegistration } from '../../lib/servers.ts'
import type { PlayerCount } from '../../shared/protocol.ts'

const NOW = 1_700_000_000_000
const MINUTE = 60 * 1000

type Row = [timestamp: number, ip: string, playerCount: PlayerCount]

function createApp (...ips: string[]): App {
  const app = new App(undefined)

  ips.forEach((ip, serverId) => {
    app.serverRegistrations.push(new ServerRegistration(app, serverId, { name: ip, ip, type: 'PC', color: '#ffffff' }))
  })

  return app
}

function openDatabase (t: TestContext, app: App): Database {
  const database = new Database(app)

  t.after(() => database.close())

  return database
}

// Creates the file as it has been written by previous versions
function writeOldDatabase (rows: Row[]): void {
  const sql = new DatabaseSync('database.sql')

  sql.exec('CREATE TABLE pings (timestamp BIGINT NOT NULL, ip TINYTEXT, playerCount MEDIUMINT)')
  insertRows(sql, rows)
  sql.close()
}

function insertRows (sql: DatabaseSync, rows: Row[]): void {
  const insert = sql.prepare('INSERT INTO pings VALUES (?, ?, ?)')

  sql.exec('BEGIN')
  rows.forEach(row => insert.run(...row))
  sql.exec('COMMIT')
}

function query (statement: string, fileName = 'database.sql') {
  const sql = new DatabaseSync(fileName, { readOnly: true })

  try {
    return sql.prepare(statement).all().map(row => Object.values(row))
  } finally {
    sql.close()
  }
}

describe('database', () => {
  beforeEach(t => {
    for (const fileName of fs.readdirSync(tempDir)) {
      if (fileName.startsWith('database')) {
        fs.rmSync(path.join(tempDir, fileName))
      }
    }

    logs.length = 0
    config.logToDatabase = true
    config.createDailyDatabaseCopy = false

    if ('mock' in t) {
      t.mock.timers.enable({ apis: ['Date'], now: NOW })
    }
  })

  test('loads a single round of pings per minute', t => {
    const rows: Row[] = []

    for (let elapsed = 10 * MINUTE; elapsed >= 0; elapsed -= 3000) {
      rows.push([NOW - elapsed, 'a', elapsed], [NOW - elapsed, 'b', elapsed === 5 * MINUTE ? null : elapsed + 1])
    }
    writeOldDatabase(rows)

    const app = createApp('a', 'b')
    openDatabase(t, app).loadGraphPoints(60 * MINUTE)

    const expected = Array.from({ length: 11 }, (_, i) => (10 - i) * MINUTE)

    assert.deepEqual(app.timeTracker.getGraphPoints(), expected.map(elapsed => (NOW - elapsed) / 1000))
    assert.deepEqual(app.serverRegistrations[0]?.graphData, expected)
    assert.deepEqual(app.serverRegistrations[1]?.graphData, expected.map(elapsed => elapsed === 5 * MINUTE ? null : elapsed + 1))
  })

  test('keeps servers aligned which have been added or removed later', t => {
    writeOldDatabase([
      [NOW - 3 * MINUTE, 'a', 1],
      [NOW - 3 * MINUTE, 'removed', 9],
      [NOW - 2 * MINUTE, 'a', 2],
      [NOW - MINUTE, 'a', 3],
      [NOW - MINUTE, 'new', 30]
    ])

    const app = createApp('new', 'a', 'never pinged')
    openDatabase(t, app).loadGraphPoints(60 * MINUTE)

    assert.deepEqual(app.serverRegistrations.map(({ graphData }) => graphData), [[null, null, 30], [1, 2, 3], [null, null, null]])
  })

  test('ignores pings older than the graph', t => {
    writeOldDatabase([[NOW - 61 * MINUTE, 'a', 1], [NOW - 30 * MINUTE, 'a', 2]])

    const app = createApp('a')
    openDatabase(t, app).loadGraphPoints(60 * MINUTE)

    assert.deepEqual(app.serverRegistrations[0]?.graphData, [2])
  })

  test('creates records from the pings of old databases', t => {
    writeOldDatabase([[NOW - 9000, 'a', 5], [NOW - 6000, 'a', 7], [NOW - 3000, 'a', 6], [NOW, 'failed', null]])

    const app = createApp('a', 'failed', 'new')
    const database = openDatabase(t, app)
    database.load()

    const expected = [
      { playerCount: 7, timestamp: (NOW - 6000) / 1000 },
      { playerCount: null, timestamp: 0 },
      { playerCount: null, timestamp: 0 }
    ]

    assert.deepEqual(app.serverRegistrations.map(({ recordData }) => recordData), expected)

    // The second start has to use the stored values
    database.updatePlayerCountRecord('new', 8, NOW)

    const restarted = createApp('a', 'failed', 'new')
    openDatabase(t, restarted).load()

    assert.deepEqual(restarted.serverRegistrations.map(({ recordData }) => recordData), [...expected.slice(0, 2), { playerCount: 8, timestamp: NOW / 1000 }])
  })

  test('stores pings, also within the daily copy', t => {
    config.createDailyDatabaseCopy = true

    openDatabase(t, createApp('a', 'b')).insertPings(NOW, [{ ip: 'a', playerCount: 5 }, { ip: 'b', playerCount: null }])

    const date = new Date(NOW)
    const copy = `database_copy_${date.getDate()}-${date.getMonth() + 1}-${date.getFullYear()}.sql`

    for (const fileName of ['database.sql', copy]) {
      assert.deepEqual(query('SELECT * FROM pings', fileName), [[NOW, 'a', 5], [NOW, 'b', null]])
    }
  })

  test('survives failed writes', t => {
    const database = openDatabase(t, createApp('a'))
    const sql = new DatabaseSync('database.sql')

    sql.exec("CREATE TRIGGER fail BEFORE INSERT ON pings WHEN NEW.ip = 'b' BEGIN SELECT RAISE(ABORT, 'failed'); END")

    database.insertPings(NOW, [{ ip: 'a', playerCount: 1 }, { ip: 'b', playerCount: 2 }])
    assert.equal(logs.length, 1)

    sql.exec('DROP TRIGGER fail')
    sql.close()

    // The failed round is not stored partially and does not affect the next one
    database.insertPings(NOW + 3000, [{ ip: 'a', playerCount: 3 }])
    assert.deepEqual(query('SELECT * FROM pings'), [[NOW + 3000, 'a', 3]])
  })

  test('deletes old pings in multiple batches, but keeps records', async t => {
    const oldest = NOW - config.graphDuration

    writeOldDatabase([
      ...Array.from({ length: 12_000 }, (_, i): Row => [oldest - 1 - i, 'a', i]),
      [oldest, 'a', 1],
      [NOW, 'a', 2]
    ])

    const database = openDatabase(t, createApp('a'))
    database.load()

    await database.deleteOldPings()

    assert.deepEqual(query('SELECT * FROM pings'), [[oldest, 'a', 1], [NOW, 'a', 2]])
    assert.equal(database.getRecord('a')?.playerCount, 11_999)
  })
})
