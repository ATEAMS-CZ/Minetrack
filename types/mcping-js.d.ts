// Only covers what is used by lib/ping.ts
declare module 'mcping-js' {
  // Parsed as is from the JSON sent by the server, see https://wiki.vg/Server_List_Ping
  export interface MinecraftServerStatus {
    players: { online: number }
    version: { protocol: number }
    favicon?: string
  }

  export type MinecraftPingCallback = (
    ...args: [err: Error, res: undefined] | [err: null, res: MinecraftServerStatus]
  ) => void

  export class MinecraftServer {
    constructor (host: string, port?: number)

    // Errors thrown by the callback are caught and passed to it again as err
    ping (timeout: number, protocolVersion: number, callback: MinecraftPingCallback): void
  }
}
