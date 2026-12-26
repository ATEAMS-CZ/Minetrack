import type { ServerMessages } from '../shared/protocol.ts'

export function messageOf<Name extends keyof ServerMessages> (name: Name, data: ServerMessages[Name]): string {
  return JSON.stringify({
    message: name,
    ...data
  })
}
