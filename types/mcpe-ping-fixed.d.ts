// Only covers what is used by lib/ping.ts
declare module 'mcpe-ping-fixed' {
  namespace ping {
    // Not an instance of Error
    interface BedrockPingError {
      error: true
      description: string
    }

    interface BedrockServerStatus {
      // Split from the advertised string, not defined if it has fewer parts than expected
      currentPlayers: string | undefined
    }

    type BedrockPingCallback = (
      ...args: [err: BedrockPingError, res: null] | [err: null, res: BedrockServerStatus]
    ) => void
  }

  function ping (server: string, port: number, callback: ping.BedrockPingCallback, timeout?: number): void

  export = ping
}
