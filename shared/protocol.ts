// Messages sent between lib/ (backend) and assets/src/ (frontend)
// All timestamps are in seconds, player counts are null for failed pings

export type ServerType = 'PC' | 'PE'

export type PlayerCount = number | null

export interface PublicServerData {
  name: string
  ip: string
  port?: number
  type: ServerType
  color: string
}

export interface PublicConfig {
  graphDurationLabel: string
  graphMaxLength: number
  serverGraphMaxLength: number
  servers: PublicServerData[]
  minecraftVersions: Record<string, string[]>
  isGraphVisible: boolean
}

export interface PlayerCountRecord {
  playerCount: PlayerCount
  timestamp: number
}

// Optional values are only sent when they are known or have changed
export interface ServerStatus {
  playerCount?: PlayerCount
  // Indexes of the supported versions within PublicConfig.minecraftVersions
  versions?: number[]
  recordData?: PlayerCountRecord
  graphPeakData?: PlayerCountRecord
  favicon?: string
  error?: { message: string }
}

export interface ServerPingHistory extends ServerStatus {
  // Not defined until the server has been pinged at least once
  playerCountHistory?: PlayerCount[]
}

export interface ServerUpdate extends ServerStatus {
  playerCount: PlayerCount
}

export interface InitPayload {
  config: PublicConfig
  timestampPoints: number[]
  servers: ServerPingHistory[]
}

export interface UpdateServersPayload {
  timestamp: number
  updateHistoryGraph: boolean
  updates: ServerUpdate[]
}

export interface HistoryGraphPayload {
  timestamps: number[]
  graphData: PlayerCount[][]
}

export interface ServerMessages {
  init: InitPayload
  updateServers: UpdateServersPayload
  historyGraph: HistoryGraphPayload
}

export type ServerMessage = {
  [Name in keyof ServerMessages]: { message: Name } & ServerMessages[Name]
}[keyof ServerMessages]

// Sent as plain text by the frontend, once per connection
export const REQUEST_HISTORY_GRAPH = 'requestHistoryGraph'
