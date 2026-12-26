import type {
  HistoryGraphPayload,
  PlayerCount,
  PlayerCountRecord,
  PublicConfig,
  PublicServerData,
  ServerMessages
} from '../../../shared/protocol.ts'

export interface ServerGraphData {
  timestamps: number[]
  playerCounts: PlayerCount[]
}

export interface Server extends PublicServerData {
  serverId: number
  favicon?: string
  versions?: number[]
  recordData?: PlayerCountRecord
  peakData?: PlayerCountRecord
  error: string | null
  // Retained for a few failed pings, used for sorting and the totals
  playerCount: number
  // Result of the last ping, null while there is an error to show instead
  displayedPlayerCount: PlayerCount
  failedPings: number
  graph: ServerGraphData
}

// Zero based position of each server, by serverId
export type Ranks = Record<number, number>

export interface Preferences {
  // Both are lists of server names, a serverId may change with the backend configuration
  favorites: readonly string[]
  hidden: readonly string[]
  showOnlyFavorites: boolean
  sortOptionIndex: number
}

interface BaseState {
  // The index of each server is its serverId
  servers: Server[]
  // Contains each serverId in the order to display
  order: number[]
  ranks: Ranks
  // Loaded separately, null until then
  history: HistoryGraphPayload | null
  preferences: Preferences
}

export interface DisconnectedState extends BaseState {
  isReady: false
  caption: string
  config: null
}

export interface ReadyState extends BaseState {
  isReady: true
  caption: null
  config: PublicConfig
}

export type State = DisconnectedState | ReadyState

export type HighlightedValue = 'player-count' | 'peak' | 'record'

export type ShowType = 'all' | 'none' | 'favorites'

type ServerMessageAction = {
  [Name in keyof ServerMessages]: { type: Name, payload: ServerMessages[Name] }
}[keyof ServerMessages]

export type Action =
  | ServerMessageAction
  | { type: 'disconnected', caption: string }
  | { type: 'caption', caption: string }
  | { type: 'loadPreferences', preferences: Preferences }
  | { type: 'sort' }
  | { type: 'cycleSort' }
  | { type: 'toggleFavorite', serverId: number }
  | { type: 'setServerVisible', serverId: number, visible: boolean }
  | { type: 'showServers', show: ShowType }
