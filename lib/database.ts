import path from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import type { StatementSync } from 'node:sqlite'

import type { PlayerCount } from '../shared/protocol.ts'

import type { App } from './app.ts'
import { config } from './config.ts'
import { logger } from './logger.ts'
import { DATA_DIR } from './paths.ts'
import { GRAPH_UPDATE_TIME_GAP, TimeTracker } from './time.ts'
import { getErrorStack } from './util.ts'

const DEFAULT_CLEANUP_INTERVAL = 60 * 60 * 1000

// Old pings are deleted in small steps since each of them blocks everything else
const CLEANUP_BATCH_SIZE = 5000

const CREATE_PINGS_TABLE = 'CREATE TABLE IF NOT EXISTS pings (timestamp BIGINT NOT NULL, ip TINYTEXT, playerCount MEDIUMINT)'
const INSERT_PING = 'INSERT INTO pings (timestamp, ip, playerCount) VALUES (?, ?, ?)'

export interface Ping {
  ip: string
  // Null represents a failed ping
  playerCount: PlayerCount
}

// Values are null if the server has never been pinged successfully
interface PlayerCountRow {
  timestamp: number | null
  playerCount: PlayerCount
}

interface DailyDatabase {
  fileName: string
  sql: DatabaseSync
  insertPing: StatementSync
}

function toNumberOrNull (value: unknown): number | null {
  return typeof value === 'number' ? value : null
}

function openDatabase (fileName: string): DatabaseSync {
  const sql = new DatabaseSync(path.join(DATA_DIR, fileName))

  // The write-ahead log avoids waiting for the disk on every ping while still surviving crashes
  // The page cache is limited to 1 MB, recent pings are all that is ever read
  sql.exec(`
    PRAGMA journal_mode = WAL;
    PRAGMA synchronous = NORMAL;
    PRAGMA busy_timeout = 5000;
    PRAGMA cache_size = -1000;
    PRAGMA journal_size_limit = 4194304;
    ${CREATE_PINGS_TABLE};
  `)

  return sql
}

// Timestamps are stored in milliseconds
export class Database {
  private readonly _app: Pick<App, 'serverRegistrations' | 'timeTracker'>
  private readonly _sql: DatabaseSync
  private readonly _insertPing: StatementSync
  private readonly _updateRecord: StatementSync

  private _dailyDatabase?: DailyDatabase
  private _cleanupInterval?: ReturnType<typeof setInterval>
  private _isDeletingOldPings = false
  private _isClosed = false

  constructor (app: Database['_app']) {
    this._app = app
    this._sql = openDatabase('database.sql')

    this._sql.exec(`
      CREATE TABLE IF NOT EXISTS players_record (timestamp BIGINT, ip TINYTEXT NOT NULL PRIMARY KEY, playerCount MEDIUMINT);
      CREATE INDEX IF NOT EXISTS ip_index ON pings (ip, playerCount);
      CREATE INDEX IF NOT EXISTS timestamp_index on PINGS (timestamp);
    `)

    this._insertPing = this._sql.prepare(INSERT_PING)
    this._updateRecord = this._sql.prepare('UPDATE players_record SET timestamp = ?, playerCount = ? WHERE ip = ?')
  }

  // Restores the state of the previous run
  load (): void {
    this.loadGraphPoints(config.graphDuration)
    this.loadRecords()
  }

  // Selects a single round of pings per minute, the others are skipped by the index and never read into memory
  // All servers of a round share the same timestamp
  loadGraphPoints (graphDuration: number): void {
    const { serverRegistrations, timeTracker } = this._app

    const endTime = TimeTracker.getEpochMillis()
    const timestamps: number[] = []

    const selectNextTimestamp = this._sql.prepare('SELECT MIN(timestamp) AS timestamp FROM pings WHERE timestamp >= ? AND timestamp <= ?')
    const selectPings = this._sql.prepare('SELECT ip, playerCount FROM pings WHERE timestamp = ?')

    // Servers sharing an address also share their pings, only the first one receives them
    const serversByIp = new Map(serverRegistrations.toReversed().map(server => [server.data.ip, server]))

    for (const server of serverRegistrations) {
      server.graphData = []
    }

    let nextTime = endTime - graphDuration + GRAPH_UPDATE_TIME_GAP

    while (true) {
      const timestamp = toNumberOrNull(selectNextTimestamp.get(nextTime, endTime)?.timestamp)

      if (timestamp === null) {
        break
      }

      timestamps.push(timestamp)

      // Servers without a ping, such as those added later, keep null to stay aligned with the timestamps
      for (const server of serverRegistrations) {
        server.graphData.push(null)
      }

      for (const { ip, playerCount } of selectPings.iterate(timestamp)) {
        const server = serversByIp.get(String(ip))

        if (server) {
          server.graphData[timestamps.length - 1] = toNumberOrNull(playerCount)
        }
      }

      nextTime = timestamp + GRAPH_UPDATE_TIME_GAP
    }

    timeTracker.loadGraphPoints(timestamps)
  }

  loadRecords (): void {
    const insertRecord = this._sql.prepare('INSERT INTO players_record (timestamp, ip, playerCount) VALUES (?, ?, ?)')

    for (const server of this._app.serverRegistrations) {
      const { ip } = server.data

      // Pre-compute the peak prior to clients connecting
      server.findNewGraphPeak()

      let record = this.getRecord(ip)

      if (!record) {
        // Records have not always been stored separately, find it within the pings
        // Allow null values, the frontend will safely handle them
        record = this.getHighestPing(ip)

        insertRecord.run(record.timestamp, ip, record.playerCount)
      }

      server.recordData = {
        playerCount: record.playerCount,
        timestamp: TimeTracker.toSeconds(record.timestamp ?? 0)
      }
    }
  }

  getRecord (ip: string): PlayerCountRow | undefined {
    const row = this._sql.prepare('SELECT timestamp, playerCount FROM players_record WHERE ip = ?').get(ip)

    return row && { timestamp: toNumberOrNull(row.timestamp), playerCount: toNumberOrNull(row.playerCount) }
  }

  getHighestPing (ip: string): PlayerCountRow {
    const row = this._sql.prepare('SELECT MAX(playerCount) AS playerCount, timestamp FROM pings WHERE ip = ?').get(ip)
    const playerCount = toNumberOrNull(row?.playerCount)

    // The timestamp is meaningless if all pings have failed
    return { playerCount, timestamp: playerCount === null ? null : toNumberOrNull(row?.timestamp) }
  }

  insertPings (timestamp: number, pings: Ping[]): void {
    // Minetrack remains usable if this fails, for example due to a full disk
    try {
      this._insertPingsTo(this._sql, this._insertPing, timestamp, pings)

      // Push a copy of the data into the database copy, if any
      // This creates an "insert only" copy of the database for archiving
      const dailyDatabase = this._getDailyDatabase()

      if (dailyDatabase) {
        this._insertPingsTo(dailyDatabase.sql, dailyDatabase.insertPing, timestamp, pings)
      }
    } catch (err) {
      logger.log('error', 'Cannot insert pings: %s', getErrorStack(err))
    }
  }

  // A single transaction is written to the disk once instead of once per server
  private _insertPingsTo (sql: DatabaseSync, insertPing: StatementSync, timestamp: number, pings: Ping[]): void {
    sql.exec('BEGIN')

    try {
      for (const { ip, playerCount } of pings) {
        insertPing.run(timestamp, ip, playerCount)
      }

      sql.exec('COMMIT')
    } catch (err) {
      // Some errors, such as a full disk, already end the transaction
      if (sql.isTransaction) {
        sql.exec('ROLLBACK')
      }
      throw err
    }
  }

  private _getDailyDatabase (): DailyDatabase | undefined {
    if (!config.createDailyDatabaseCopy) {
      return
    }

    const date = new Date()
    const fileName = `database_copy_${date.getDate()}-${date.getMonth() + 1}-${date.getFullYear()}.sql`

    if (fileName !== this._dailyDatabase?.fileName) {
      this._dailyDatabase?.sql.close()

      // This does not create indexes since it is only inserted to
      const sql = openDatabase(fileName)

      this._dailyDatabase = { fileName, sql, insertPing: sql.prepare(INSERT_PING) }
    }

    return this._dailyDatabase
  }

  updatePlayerCountRecord (ip: string, playerCount: number, timestamp: number): void {
    try {
      this._updateRecord.run(timestamp, playerCount, ip)
    } catch (err) {
      logger.log('error', 'Cannot update player count record of %s: %s', ip, getErrorStack(err))
    }
  }

  // Pings older than the historical graph are never read again, records are stored separately
  scheduleOldPingsCleanup (): void {
    const cleanup = () => {
      this.deleteOldPings().catch(err => logger.log('error', 'Cannot delete old pings: %s', getErrorStack(err)))
    }

    this._cleanupInterval = setInterval(cleanup, config.oldPingsCleanup?.interval || DEFAULT_CLEANUP_INTERVAL)

    cleanup()
  }

  async deleteOldPings (): Promise<void> {
    if (this._isDeletingOldPings) {
      return
    }

    this._isDeletingOldPings = true

    try {
      const oldestTimestamp = TimeTracker.getEpochMillis() - config.graphDuration
      const deleteBatch = this._sql.prepare('DELETE FROM pings WHERE rowid IN (SELECT rowid FROM pings WHERE timestamp < ? LIMIT ?)')

      let deleted = 0
      let changes: number

      do {
        changes = Number(deleteBatch.run(oldestTimestamp, CLEANUP_BATCH_SIZE).changes)
        deleted += changes

        // Allow pings and requests to be handled between the batches
        await new Promise(resolve => setImmediate(resolve))
      } while (changes === CLEANUP_BATCH_SIZE && !this._isClosed)

      if (deleted > 0) {
        logger.log('info', 'Deleted %d old pings', deleted)
      }
    } finally {
      this._isDeletingOldPings = false
    }
  }

  close (): void {
    this._isClosed = true

    clearInterval(this._cleanupInterval)

    this._dailyDatabase?.sql.close()
    this._sql.close()
  }
}
