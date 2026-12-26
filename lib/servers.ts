import crypto from 'node:crypto'

import type { PlayerCount, PlayerCountRecord, PublicServerData, ServerPingHistory, ServerStatus, ServerUpdate } from '../shared/protocol.ts'

import type { App } from './app.ts'
import { config, minecraftVersions } from './config.ts'
import type { ServerEntry } from './config.ts'
import { DNSResolver } from './dns.ts'
import type { PingError, PingResult } from './ping.ts'
import { getHashedFaviconUrl } from './server.ts'
import { GRAPH_UPDATE_TIME_GAP, TimeTracker } from './time.ts'
import { getPlayerCountOrNull } from './util.ts'

interface ServerData extends ServerEntry {
  color: string
}

export interface ProtocolVersion {
  protocolId: number
  // Index within minecraft_versions.json
  protocolIndex: number
}

interface Favicon {
  dataUri: string
  // Used to build a unique URL, see #getFaviconUrl
  hash: string
}

export class ServerRegistration {
  readonly serverId: number
  readonly data: ServerData
  readonly dnsResolver: DNSResolver

  // Last favicon returned by the server, not used if data.favicon is defined
  favicon?: Favicon
  versions: number[] = []
  recordData?: PlayerCountRecord
  graphData: PlayerCount[] = []

  private readonly _app: Pick<App, 'database' | 'timeTracker'>
  private readonly _pingHistory: PlayerCount[] = []
  private _graphPeakIndex?: number
  private _nextProtocolIndex = 0

  constructor (app: ServerRegistration['_app'], serverId: number, data: ServerData) {
    this._app = app
    this.serverId = serverId
    this.data = data
    this.dnsResolver = new DNSResolver(this.data.ip, this.data.port)
  }

  handlePing (timestamp: number, result: PingResult, version: ProtocolVersion, updateHistoryGraph: boolean): ServerUpdate {
    // Use null to represent a failed ping
    const unsafePlayerCount = getPlayerCountOrNull(result.resp)

    // Store into in-memory ping data
    TimeTracker.pushAndShift(this._pingHistory, unsafePlayerCount, TimeTracker.getMaxServerGraphDataLength())

    // Only notify the frontend to append to the historical graph
    // if both the graphing behavior is enabled and the backend agrees
    // that the ping is eligible for addition
    if (updateHistoryGraph) {
      TimeTracker.pushAndShift(this.graphData, unsafePlayerCount, TimeTracker.getMaxGraphDataLength())
    }

    // Delegate out update payload generation
    return this.getUpdate(timestamp, result, version)
  }

  private getUpdate (timestamp: number, { resp, err }: PingResult, version: ProtocolVersion): ServerUpdate {
    if (err) {
      return {
        // Always append a playerCount value
        playerCount: null,
        // Append a filtered copy of err
        // This ensures any unintended data is not leaked
        error: this.filterError(err)
      }
    }

    const update: ServerUpdate = {
      playerCount: resp.players.online
    }

    if (resp.version && this.updateProtocolVersionCompat(resp.version, version.protocolId, version.protocolIndex)) {
      // Append an updated version listing
      update.versions = this.versions
    }

    // The player count of a record is null if the server has never been pinged successfully
    if (config.logToDatabase && (!this.recordData || resp.players.online > (this.recordData.playerCount ?? 0))) {
      this.recordData = {
        playerCount: resp.players.online,
        timestamp: TimeTracker.toSeconds(timestamp)
      }

      // Append an updated recordData
      update.recordData = this.recordData

      // Update record in database
      this._app.database?.updatePlayerCountRecord(this.data.ip, resp.players.online, timestamp)
    }

    if (this.updateFavicon(resp.favicon)) {
      update.favicon = this.getFaviconUrl()
    }

    if (config.logToDatabase) {
      // Update calculated graph peak regardless if the graph is being updated
      // This can cause a (harmless) desync between live and stored data, but it allows it to be more accurate for long surviving processes
      if (this.findNewGraphPeak()) {
        update.graphPeakData = this.getGraphPeak()
      }
    }

    return update
  }

  getPingHistory (): ServerPingHistory {
    const status: ServerStatus = {
      recordData: this.recordData,
      // The value is lazy computed and conditional that config->logToDatabase == true
      graphPeakData: this.getGraphPeak(),
      favicon: this.getFaviconUrl()
    }

    const playerCount = this._pingHistory.at(-1)

    if (playerCount === undefined) {
      return {
        ...status,
        error: {
          message: 'Pinging...'
        }
      }
    }

    return {
      ...status,
      versions: this.versions,
      // Assume the ping was a success and define result
      // pingHistory does not keep error references, so its impossible to detect if this is an error
      // It is also pointless to store that data since it will be short lived
      playerCount,
      // Send a copy of pingHistory
      // Include the last value even though it is contained within payload
      // The frontend will only push to its graphData from playerCountHistory
      playerCountHistory: this._pingHistory
    }
  }

  loadGraphPoints (startTime: number, timestamps: number[], points: PlayerCount[]): void {
    this.graphData = TimeTracker.everyN(timestamps, startTime, GRAPH_UPDATE_TIME_GAP, (i) => points[i] ?? null)
  }

  findNewGraphPeak (): boolean {
    const lastGraphPeakIndex = this._graphPeakIndex

    let peakIndex: number | undefined
    let peak = -1

    this.graphData.forEach((point, i) => {
      if (point !== null && point > peak) {
        peakIndex = i
        peak = point
      }
    })

    this._graphPeakIndex = peakIndex

    return peakIndex !== undefined && peakIndex !== lastGraphPeakIndex
  }

  getGraphPeak (): PlayerCountRecord | undefined {
    if (this._graphPeakIndex === undefined) {
      return
    }
    return {
      playerCount: this.graphData[this._graphPeakIndex] ?? null,
      timestamp: this._app.timeTracker.getGraphPointAt(this._graphPeakIndex)
    }
  }

  updateFavicon (dataUri: string | undefined): boolean {
    // If data.favicon is defined, then a favicon override is present
    // Disregard the incoming favicon, regardless if it is different
    if (this.data.favicon) {
      return false
    }

    if (dataUri && dataUri !== this.favicon?.dataUri) {
      this.favicon = {
        dataUri,
        hash: crypto.createHash('md5').update(dataUri).digest('hex')
      }

      return true
    }

    return false
  }

  getFaviconUrl (): string | undefined {
    return this.favicon ? getHashedFaviconUrl(this.favicon.hash) : this.data.favicon
  }

  updateProtocolVersionCompat (incomingId: number, outgoingId: number, protocolIndex: number): boolean {
    // If the result version matches the attempted version, the version is supported
    const isSuccess = incomingId === outgoingId
    const indexOf = this.versions.indexOf(protocolIndex)

    // Test indexOf to avoid inserting previously recorded protocolIndex values
    if (isSuccess && indexOf < 0) {
      this.versions.push(protocolIndex)

      // Sort versions in ascending order
      // This matches protocol ids to Minecraft versions release order
      this.versions.sort((a, b) => a - b)

      return true
    } else if (!isSuccess && indexOf >= 0) {
      this.versions.splice(indexOf, 1)
      return true
    }
    return false
  }

  // Cycles through all known versions, each ping tests if the server supports the next one
  getNextProtocolVersion (): ProtocolVersion {
    // Minecraft Bedrock Edition does not have protocol versions
    if (this.data.type === 'PE') {
      return {
        protocolId: 0,
        protocolIndex: 0
      }
    }

    const protocolVersions = minecraftVersions[this.data.type]
    const protocolIndex = this._nextProtocolIndex
    const version = protocolVersions[protocolIndex]

    if (!version) {
      throw new Error('minecraft_versions.json does not contain any versions')
    }

    this._nextProtocolIndex = (protocolIndex + 1) % protocolVersions.length

    return {
      protocolId: version.protocolId,
      protocolIndex
    }
  }

  filterError (err: PingError): { message: string } {
    const { message, description, errno }: { message?: string, description?: string, errno?: number } = err

    // Use the first possible value
    const text = String(message || description || errno || 'Unknown error')

    return {
      // Trim the message if too long
      message: text.length > 28 ? text.substring(0, 28) + '...' : text
    }
  }

  getPublicData (): PublicServerData {
    // Return a custom object instead of data directly to avoid data leakage
    return {
      name: this.data.name,
      ip: this.data.ip,
      type: this.data.type,
      color: this.data.color
    }
  }
}
