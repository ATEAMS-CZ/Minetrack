import dns from 'node:dns'

import { config } from './config.ts'
import { logger } from './logger.ts'
import { TimeTracker } from './time.ts'

const SKIP_SRV_TIMEOUT = config.skipSrvTimeout || 60 * 60 * 1000

type ResolveCallback = (host: string, port: number | undefined, remainingTimeout: number) => void

export class DNSResolver {
  private readonly _ip: string
  private readonly _port: number | undefined
  private _skipSrvUntil?: number

  constructor (ip: string, port?: number) {
    this._ip = ip
    this._port = port
  }

  private _skipSrv (): void {
    this._skipSrvUntil = TimeTracker.getEpochMillis() + SKIP_SRV_TIMEOUT
  }

  private _isSkipSrv (): boolean {
    return this._skipSrvUntil !== undefined && TimeTracker.getEpochMillis() <= this._skipSrvUntil
  }

  resolve (callback: ResolveCallback): void {
    if (this._isSkipSrv()) {
      callback(this._ip, this._port, config.rates.connectTimeout)

      return
    }

    const startTime = TimeTracker.getEpochMillis()

    let callbackFired = false

    const fireCallback = (ip?: string, port?: number) => {
      if (!callbackFired) {
        callbackFired = true

        // Send currentTime - startTime to provide remaining connectionTime allowance
        const remainingTime = config.rates.connectTimeout - (TimeTracker.getEpochMillis() - startTime)

        callback(ip || this._ip, port || this._port, remainingTime)
      }
    }

    const timeoutCallback = setTimeout(() => fireCallback(), config.rates.connectTimeout)

    dns.resolveSrv('_minecraft._tcp.' + this._ip, (err, records) => {
      // Cancel the timeout handler if not already fired
      if (!callbackFired) {
        clearTimeout(timeoutCallback)
      }

      // Records are not defined if the lookup failed, and may be empty if it succeeded
      const record = err ? undefined : records[0]

      if (!record) {
        // Compare config.skipSrvTimeout directly since SKIP_SRV_TIMEOUT has an or'd value
        const isSkipSrvTimeoutDisabled = config.skipSrvTimeout === 0

        // Only activate _skipSrv if the skipSrvTimeout value is either undefined or > 0
        // 0 represents a disabled flag
        if (!this._isSkipSrv() && !isSkipSrvTimeoutDisabled) {
          this._skipSrv()

          logger.log('warn', 'No SRV records were resolved for %s. Minetrack will skip attempting to resolve %s SRV records for %d minutes.', this._ip, this._ip, SKIP_SRV_TIMEOUT / (60 * 1000))
        }

        fireCallback()
      } else {
        fireCallback(record.name, record.port)
      }
    })
  }
}
