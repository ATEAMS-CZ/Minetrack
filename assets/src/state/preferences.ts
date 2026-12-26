import { SORT_OPTIONS } from './selectors.ts'
import type { Preferences } from './types.ts'

const FAVORITE_SERVERS_STORAGE_KEY = 'minetrack_favorite_servers'
const HIDDEN_SERVERS_STORAGE_KEY = 'minetrack_hidden_servers'
const SHOW_FAVORITES_STORAGE_KEY = 'minetrack_show_favorites'
const SORT_OPTION_INDEX_STORAGE_KEY = 'minetrack_sort_option_index'

// Compared by identity to tell apart "nothing loaded or changed yet" from real preferences
export const DEFAULT_PREFERENCES: Preferences = Object.freeze({
  favorites: Object.freeze([]),
  hidden: Object.freeze([]),
  showOnlyFavorites: false,
  sortOptionIndex: 0
})

function writeItem (key: string, value: string | null): void {
  try {
    if (value === null) {
      localStorage.removeItem(key)
    } else {
      localStorage.setItem(key, value)
    }
  } catch {
    // The preference still applies until the page is closed
  }
}

function parseServerNames (value: string | null): string[] {
  if (value === null) {
    return []
  }

  try {
    const serverNames: unknown = JSON.parse(value)

    return Array.isArray(serverNames) ? serverNames.filter(name => typeof name === 'string') : []
  } catch {
    return []
  }
}

function parseSortOptionIndex (value: string | null): number {
  const sortOptionIndex = parseInt(value ?? '')

  return sortOptionIndex in SORT_OPTIONS ? sortOptionIndex : DEFAULT_PREFERENCES.sortOptionIndex
}

// Returns null if there is no storage to load from, which is not the same as it being empty
export function loadPreferences (): Preferences | null {
  try {
    const showOnlyFavorites = Boolean(localStorage.getItem(SHOW_FAVORITES_STORAGE_KEY))

    return {
      favorites: parseServerNames(localStorage.getItem(FAVORITE_SERVERS_STORAGE_KEY)),
      // Hidden servers and "Only Favorites" mode are mutually exclusive
      hidden: showOnlyFavorites ? [] : parseServerNames(localStorage.getItem(HIDDEN_SERVERS_STORAGE_KEY)),
      showOnlyFavorites,
      sortOptionIndex: parseSortOptionIndex(localStorage.getItem(SORT_OPTION_INDEX_STORAGE_KEY))
    }
  } catch {
    // Accessing localStorage throws when it is unavailable or blocked by the browser
    return null
  }
}

// Default values are removed instead of being stored
export function savePreferences ({ favorites, hidden, showOnlyFavorites, sortOptionIndex }: Preferences): void {
  writeItem(FAVORITE_SERVERS_STORAGE_KEY, favorites.length > 0 ? JSON.stringify(favorites) : null)
  writeItem(HIDDEN_SERVERS_STORAGE_KEY, hidden.length > 0 && !showOnlyFavorites ? JSON.stringify(hidden) : null)
  writeItem(SHOW_FAVORITES_STORAGE_KEY, showOnlyFavorites ? 'true' : null)
  writeItem(SORT_OPTION_INDEX_STORAGE_KEY, sortOptionIndex !== DEFAULT_PREFERENCES.sortOptionIndex ? String(sortOptionIndex) : null)
}
