import type { PlayerCount } from '../shared/protocol.ts'
import type { PingResponse } from './ping.ts'

export function getPlayerCountOrNull (resp: PingResponse | undefined): PlayerCount {
  if (resp) {
    return resp.players.online
  } else {
    return null
  }
}

// Anything can be thrown, only errors have a stack
export function getErrorStack (err: unknown): string {
  return (err instanceof Error && err.stack) || String(err)
}
