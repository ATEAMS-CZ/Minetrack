import type { HighlightedValue, ReadyState, Server, State } from './types.ts'

interface SortOption {
  getName: (state: ReadyState) => string
  compare: (a: Server, b: Server) => number
  isSupported: (state: ReadyState) => boolean
  highlightedValue: HighlightedValue
}

function comparePlayerCountsOf (key: 'peakData' | 'recordData') {
  return (a: Server, b: Server): number => {
    const dataA = a[key]
    const dataB = b[key]

    if (dataA && dataB) {
      return (dataB.playerCount ?? 0) - (dataA.playerCount ?? 0)
    }
    // Servers without any data are sorted last
    return Number(Boolean(dataB)) - Number(Boolean(dataA))
  }
}

const DEFAULT_SORT_OPTION: SortOption = {
  getName: () => 'Players',
  compare: (a, b) => b.playerCount - a.playerCount,
  isSupported: () => true,
  highlightedValue: 'player-count'
}

// The array index is what is saved as the preferred sort option, do not reorder
export const SORT_OPTIONS: readonly SortOption[] = [
  DEFAULT_SORT_OPTION,
  {
    getName: (state) => `${state.config.graphDurationLabel} Peak`,
    compare: comparePlayerCountsOf('peakData'),
    isSupported: (state) => state.servers.some(server => server.peakData),
    highlightedValue: 'peak'
  },
  {
    getName: () => 'Record',
    compare: comparePlayerCountsOf('recordData'),
    isSupported: (state) => state.servers.some(server => server.recordData),
    highlightedValue: 'record'
  }
]

export function getSortOptionAt (index: number): SortOption {
  return SORT_OPTIONS[index] ?? DEFAULT_SORT_OPTION
}

export function getSortOption (state: State): { name: string, highlightedValue: HighlightedValue } {
  const { getName, highlightedValue } = getSortOptionAt(state.preferences.sortOptionIndex)

  return {
    // Names may depend on the config, which is not available while disconnected
    name: state.isReady ? getName(state) : '...',
    highlightedValue
  }
}

export function getTotalPlayerCount (state: State): number {
  return state.servers.reduce((sum, server) => sum + server.playerCount, 0)
}

export function isFavorite (state: State, server: Server): boolean {
  return state.preferences.favorites.includes(server.name)
}

export function isServerVisible (state: State, server: Server): boolean {
  // In "Only Favorites" mode the visibility follows the favorite status
  if (state.preferences.showOnlyFavorites) {
    return isFavorite(state, server)
  }
  return !state.preferences.hidden.includes(server.name)
}

export function getOrderedServers (state: State): Server[] {
  return state.order.flatMap(serverId => state.servers[serverId] ?? [])
}
