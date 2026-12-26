import minecraftBedrockPing from 'mcpe-ping-fixed'
import type { BedrockPingError } from 'mcpe-ping-fixed'
import { MinecraftServer } from 'mcping-js'

import type { ServerUpdate } from '../shared/protocol.ts'

import type { App } from './app.ts'
import { config } from './config.ts'
import type { Ping } from './database.ts'
import { logger } from './logger.ts'
import { messageOf } from './message.ts'
import type { ProtocolVersion, ServerRegistration } from './servers.ts'
import { TimeTracker } from './time.ts'
import { getPlayerCountOrNull } from './util.ts'

export interface PingResponse {
  players: {
    online: number
  }
  // Protocol version id, only known for Minecraft Java Edition
  version?: number
  // Data URI
  favicon?: string
}

export type PingError = NodeJS.ErrnoException | BedrockPingError

export type PingResult =
  | { resp: PingResponse, err?: undefined }
  | { resp?: undefined, err: PingError }

type VersionedPingResult = PingResult & { version: ProtocolVersion }

function ping (serverRegistration: ServerRegistration, timeout: number, onResult: (result: PingResult) => void, protocolId: number): void {
  const { ip, port, type } = serverRegistration.data

  switch (type) {
    case 'PC':
      serverRegistration.dnsResolver.resolve((host, port, remainingTimeout) => {
        const server = new MinecraftServer(host, port || 25565)

        server.ping(remainingTimeout, protocolId, (err, res) => {
          if (err) {
            onResult({ err })
          } else {
            const resp: PingResponse = {
              players: {
                online: capPlayerCount(ip, parseInt(String(res.players.online)))
              },
              version: parseInt(String(res.version.protocol))
            }

            // Ensure the returned favicon is a data URI
            if (res.favicon && res.favicon.startsWith('data:image/')) {
              resp.favicon = res.favicon
            }

            onResult({ resp })
          }
        })
      })
      break

    case 'PE':
      minecraftBedrockPing(ip, port || 19132, (err, res) => {
        if (err) {
          onResult({ err })
        } else {
          onResult({
            resp: {
              players: {
                online: capPlayerCount(ip, parseInt(String(res.currentPlayers)))
              }
            }
          })
        }
      }, timeout)
      break
  }
}

// player count can be up to 1^32-1, which is a massive scale and destroys browser performance when rendering graphs
// Artificially cap and warn to prevent propogating garbage
export function capPlayerCount (host: string, playerCount: number): number {
  const maxPlayerCount = 250000

  if (playerCount > maxPlayerCount) {
    logger.log('warn', '%s returned a player count of %d, Minetrack has capped it to %d to prevent browser performance issues with graph rendering. If this is in error, please edit maxPlayerCount in ping.ts!', host, playerCount, maxPlayerCount)

    return maxPlayerCount
  } else if (!(playerCount >= 0)) {
    // Also matches NaN, the player count is parsed from whatever the server returned
    logger.log('warn', '%s returned an invalid player count of %d, setting to 0.', host, playerCount)

    return 0
  }
  return playerCount
}

export class PingController {
  private readonly _app: App
  private _isRunningTasks = false
  private _interval?: ReturnType<typeof setInterval>

  constructor (app: App) {
    this._app = app
  }

  schedule (): void {
    this._interval = setInterval(this.pingAll, config.rates.pingAll)

    this.pingAll()
  }

  stop (): void {
    clearInterval(this._interval)
  }

  pingAll = (): void => {
    const point = this._app.timeTracker.newPointTimestamp()
    const { timestamp, updateHistoryGraph } = point

    this.startPingTasks(results => {
      // Store the timestamp alongside its results to keep both the same length
      this._app.timeTracker.addPointTimestamp(point)

      const updates: ServerUpdate[] = []
      const pings: Ping[] = []

      for (const serverRegistration of this._app.serverRegistrations) {
        const result = results[serverRegistration.serverId]

        // All results are defined once the ping tasks are complete
        if (!result) {
          continue
        }

        pings.push({ ip: serverRegistration.data.ip, playerCount: getPlayerCountOrNull(result.resp) })

        // Generate a combined update payload
        // This includes any modified fields and flags used by the frontend
        // This will not be cached and can contain live metadata
        updates[serverRegistration.serverId] = serverRegistration.handlePing(timestamp, result, result.version, updateHistoryGraph)
      }

      // Log to database if enabled
      this._app.database?.insertPings(timestamp, pings)

      // Send object since updates uses serverIds as keys
      // Send a single timestamp entry since it is shared
      this._app.server.broadcast(messageOf('updateServers', {
        timestamp: TimeTracker.toSeconds(timestamp),
        updateHistoryGraph,
        updates
      }))
    })
  }

  startPingTasks = (callback: (results: VersionedPingResult[]) => void): void => {
    if (this._isRunningTasks) {
      logger.log('warn', 'Started re-pinging servers before the last loop has finished! You may need to increase "rates.pingAll" in config.json')

      return
    }

    this._isRunningTasks = true

    // Uses serverIds as keys, entries are not defined until the ping of their server is complete
    const results: VersionedPingResult[] = []

    for (const serverRegistration of this._app.serverRegistrations) {
      const version = serverRegistration.getNextProtocolVersion()

      ping(serverRegistration, config.rates.connectTimeout, result => {
        if (result.err && config.logFailedPings !== false) {
          logger.log('error', 'Failed to ping %s: %s', serverRegistration.data.ip, 'message' in result.err ? result.err.message : result.err.description)
        }

        results[serverRegistration.serverId] = { ...result, version }

        if (Object.keys(results).length === this._app.serverRegistrations.length) {
          // Loop has completed, release the locking flag
          this._isRunningTasks = false

          callback(results)
        }
      }, version.protocolId)
    }
  }
}
