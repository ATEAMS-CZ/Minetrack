import fs from 'node:fs'
import path from 'node:path'
import { format, styleText } from 'node:util'

import { DATA_DIR } from './paths.ts'

const LOG_FILE = path.join(DATA_DIR, 'minetrack.log')

// Once reached, the file is moved to minetrack.log.1 which replaces the previous one
const MAX_LOG_FILE_SIZE = 5 * 1024 * 1024

const LEVEL_COLORS = {
  info: 'green',
  warn: 'yellow',
  error: 'red'
} as const

type Level = keyof typeof LEVEL_COLORS

class Logger {
  private _fd?: number
  private _size = 0

  // Supports printf style arguments, e.g. log('info', '%s connected', ip)
  log (level: Level, message: string, ...args: unknown[]): void {
    const text = format(message, ...args)
    const date = new Date()

    console.log(`${date.toLocaleTimeString()} ${date.toLocaleDateString()} - ${styleText(LEVEL_COLORS[level], level)}: ${text}`)

    this._writeToFile(JSON.stringify({ level, message: text, timestamp: date.toISOString() }) + '\n')
  }

  private _writeToFile (line: string): void {
    try {
      if (this._fd !== undefined && this._size >= MAX_LOG_FILE_SIZE) {
        fs.closeSync(this._fd)
        this._fd = undefined
        fs.renameSync(LOG_FILE, `${LOG_FILE}.1`)
      }

      if (this._fd === undefined) {
        this._fd = fs.openSync(LOG_FILE, 'a')
        this._size = fs.fstatSync(this._fd).size
      }

      this._size += fs.writeSync(this._fd, line)
    } catch (err) {
      // A full disk or missing permissions must not stop Minetrack, the message has already been printed
      console.error('Cannot write to %s: %s', LOG_FILE, err)
    }
  }
}

export const logger = new Logger()
