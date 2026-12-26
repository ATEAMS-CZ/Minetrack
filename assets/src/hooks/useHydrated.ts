import { useSyncExternalStore } from 'react'

const subscribe = () => () => {}

// Returns false on the server and while hydrating, and true afterwards
// Use it to defer output which depends on the locale or timezone of the browser
export function useHydrated (): boolean {
  return useSyncExternalStore(subscribe, () => true, () => false)
}
