import sqlite from 'sqlite3'

import type { PlayerCount } from '../shared/protocol.ts'

import type { App } from './app.ts'
import { config } from './config.ts'
import { logger } from './logger.ts'
import { TimeTracker } from './time.ts'

// Timestamps are stored in milliseconds
interface PingRow {
  timestamp: number
  ip: string
  playerCount: PlayerCount
}

// Values are null if the server has never been pinged successfully
interface RecordRow {
  timestamp: number | null
  playerCount: PlayerCount
}

export class Database {
  private readonly _app: Pick<App, 'serverRegistrations' | 'timeTracker'>
  private readonly _sql = new sqlite.Database('database.sql')

  private _currentDatabaseCopy?: { fileName: string, instance: sqlite.Database }

  constructor (app: Database['_app']) {
    this._app = app
  }

  getDailyDatabase (): sqlite.Database | undefined {
    if (!config.createDailyDatabaseCopy) {
      return
    }

    const date = new Date()
    const fileName = `database_copy_${date.getDate()}-${date.getMonth() + 1}-${date.getFullYear()}.sql`

    if (fileName !== this._currentDatabaseCopy?.fileName) {
      this._currentDatabaseCopy?.instance.close()

      const instance = new sqlite.Database(fileName)

      this._currentDatabaseCopy = { fileName, instance }

      // Ensure the initial tables are created
      // This does not created indexes since it is only inserted to
      instance.serialize(() => {
        instance.run('CREATE TABLE IF NOT EXISTS pings (timestamp BIGINT NOT NULL, ip TINYTEXT, playerCount MEDIUMINT)', err => {
          if (err) {
            logger.log('error', 'Cannot create initial table for daily database')
            throw err
          }
        })
      })
    }

    return this._currentDatabaseCopy.instance
  }

  ensureIndexes (callback: () => void): void {
    const handleError = (err: Error | null) => {
      if (err) {
        logger.log('error', 'Cannot create table or table index')
        throw err
      }
    }

    this._sql.serialize(() => {
      this._sql.run('CREATE TABLE IF NOT EXISTS pings (timestamp BIGINT NOT NULL, ip TINYTEXT, playerCount MEDIUMINT)', handleError)
      this._sql.run('CREATE TABLE IF NOT EXISTS players_record (timestamp BIGINT, ip TINYTEXT NOT NULL PRIMARY KEY, playerCount MEDIUMINT)', handleError)
      this._sql.run('CREATE INDEX IF NOT EXISTS ip_index ON pings (ip, playerCount)', handleError)
      this._sql.run('CREATE INDEX IF NOT EXISTS timestamp_index on PINGS (timestamp)', [], err => {
        handleError(err)
        // Queries are executed one at a time; this is the last one.
        // Note that queries not scheduled directly in the callback function of
        // #serialize are not necessarily serialized.
        callback()
      })
    })
  }

  loadGraphPoints (graphDuration: number, callback: () => void): void {
    // Query recent pings
    const endTime = TimeTracker.getEpochMillis()
    const startTime = endTime - graphDuration

    this.getRecentPings(startTime, endTime, pingData => {
      const relativeGraphData = new Map<string, { timestamps: number[], playerCounts: PlayerCount[] }>()

      for (const row of pingData) {
        // Load into temporary map
        // This will be culled prior to being pushed to the serverRegistration
        let graphData = relativeGraphData.get(row.ip)
        if (!graphData) {
          graphData = { timestamps: [], playerCounts: [] }
          relativeGraphData.set(row.ip, graphData)
        }

        // DANGER!
        // This will pull the timestamp from each row into memory
        // This is built under the assumption that each round of pings shares the same timestamp
        // This enables all timestamp arrays to have consistent point selection and graph correctly
        graphData.timestamps.push(row.timestamp)
        graphData.playerCounts.push(row.playerCount)
      }

      for (const [ip, { timestamps, playerCounts }] of relativeGraphData) {
        // Match IPs to serverRegistration object
        const serverRegistration = this._app.serverRegistrations.find(({ data }) => data.ip === ip)

        // Push the data into the instance and cull if needed
        serverRegistration?.loadGraphPoints(startTime, timestamps, playerCounts)
      }

      // Since all timestamps are shared, use the array from the first ServerRegistration
      // This is very dangerous and can break if data is out of sync
      const [firstGraphData] = relativeGraphData.values()

      if (firstGraphData) {
        this._app.timeTracker.loadGraphPoints(startTime, firstGraphData.timestamps)
      }

      callback()
    })
  }

  loadRecords (callback: () => void): void {
    let completedTasks = 0

    this._app.serverRegistrations.forEach(serverRegistration => {
      const { ip } = serverRegistration.data

      // Find graphPeaks
      // This pre-computes the values prior to clients connecting
      serverRegistration.findNewGraphPeak()

      // Query recordData
      // When complete increment completeTasks to know when complete
      this.getRecord(ip, record => {
        if (record) {
          serverRegistration.recordData = {
            playerCount: record.playerCount,
            timestamp: TimeTracker.toSeconds(record.timestamp ?? 0)
          }
        } else {
          this.getRecordLegacy(ip, legacyRecord => {
            // New values that will be inserted to table
            // If legacy record found, use it for insertion
            const { timestamp, playerCount } = legacyRecord ?? { timestamp: null, playerCount: null }

            // Set record to recordData
            serverRegistration.recordData = {
              playerCount,
              timestamp: TimeTracker.toSeconds(timestamp ?? 0)
            }

            // Insert server entry to records table
            const statement = this._sql.prepare('INSERT INTO players_record (timestamp, ip, playerCount) VALUES (?, ?, ?)')
            statement.run([timestamp, ip, playerCount], err => {
              if (err) {
                logger.error(`Cannot insert initial player count record of ${ip}`)
                throw err
              }
            })
            statement.finalize()
          })
        }

        // Check if completedTasks hit the finish value
        // Fire callback since #readyDatabase is complete
        if (++completedTasks === this._app.serverRegistrations.length) {
          callback()
        }
      })
    })
  }

  getRecentPings (startTime: number, endTime: number, callback: (rows: PingRow[]) => void): void {
    this._sql.all<PingRow>('SELECT * FROM pings WHERE timestamp >= ? AND timestamp <= ?', [
      startTime,
      endTime
    ], (err, rows) => {
      if (err) {
        logger.log('error', 'Cannot get recent pings')
        throw err
      }
      callback(rows)
    })
  }

  // The record is undefined if not found
  // Allow null player counts and timestamps, the frontend will safely handle them
  getRecord (ip: string, callback: (record: RecordRow | undefined) => void): void {
    this._sql.all<RecordRow>('SELECT playerCount, timestamp FROM players_record WHERE ip = ?', [
      ip
    ], (err, rows) => {
      if (err) {
        logger.log('error', `Cannot get ping record for ${ip}`)
        throw err
      }

      callback(rows[0])
    })
  }

  // Retrieves record from pings table, used for converting to separate table
  getRecordLegacy (ip: string, callback: (record: RecordRow | undefined) => void): void {
    this._sql.all<RecordRow>('SELECT MAX(playerCount) AS playerCount, timestamp FROM pings WHERE ip = ?', [
      ip
    ], (err, rows) => {
      if (err) {
        logger.log('error', `Cannot get legacy ping record for ${ip}`)
        throw err
      }

      // For empty results, rows will be length 1 with [null, null]
      const record = rows[0]

      // Allow null timestamps, the frontend will safely handle them
      // This allows insertion of free standing records without a known timestamp
      callback(record && record.playerCount !== null ? record : undefined)
    })
  }

  insertPing (ip: string, timestamp: number, unsafePlayerCount: PlayerCount): void {
    this._insertPingTo(ip, timestamp, unsafePlayerCount, this._sql)

    // Push a copy of the data into the database copy, if any
    // This creates an "insert only" copy of the database for archiving
    const dailyDatabase = this.getDailyDatabase()
    if (dailyDatabase) {
      this._insertPingTo(ip, timestamp, unsafePlayerCount, dailyDatabase)
    }
  }

  private _insertPingTo (ip: string, timestamp: number, unsafePlayerCount: PlayerCount, db: sqlite.Database): void {
    const statement = db.prepare('INSERT INTO pings (timestamp, ip, playerCount) VALUES (?, ?, ?)')
    statement.run([timestamp, ip, unsafePlayerCount], err => {
      if (err) {
        logger.error(`Cannot insert ping record of ${ip} at ${timestamp}`)
        throw err
      }
    })
    statement.finalize()
  }

  updatePlayerCountRecord (ip: string, playerCount: number, timestamp: number): void {
    const statement = this._sql.prepare('UPDATE players_record SET timestamp = ?, playerCount = ? WHERE ip = ?')
    statement.run([timestamp, playerCount, ip], err => {
      if (err) {
        logger.error(`Cannot update player count record of ${ip} at ${timestamp}`)
        throw err
      }
    })
    statement.finalize()
  }

  initOldPingsDelete (callback: () => void): void {
    // Delete old pings on startup
    logger.info('Deleting old pings..')
    this.deleteOldPings(() => {
      const oldPingsCleanupInterval = config.oldPingsCleanup?.interval || 3600000
      if (oldPingsCleanupInterval > 0) {
        // Delete old pings periodically
        setInterval(() => this.deleteOldPings(), oldPingsCleanupInterval)
      }

      callback()
    })
  }

  deleteOldPings (callback?: () => void): void {
    // The oldest timestamp that will be kept
    const oldestTimestamp = TimeTracker.getEpochMillis() - config.graphDuration

    const deleteStart = TimeTracker.getEpochMillis()
    const statement = this._sql.prepare('DELETE FROM pings WHERE timestamp < ?;')
    statement.run([oldestTimestamp], err => {
      if (err) {
        logger.error('Cannot delete old pings')
        throw err
      } else {
        const deleteTook = TimeTracker.getEpochMillis() - deleteStart
        logger.info(`Old pings deleted in ${deleteTook}ms`)

        if (callback) {
          callback()
        }
      }
    })
    statement.finalize()
  }
}
