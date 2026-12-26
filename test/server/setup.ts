// Must be imported before anything from lib/
// Files such as minetrack.log and favicons/ are resolved from the working directory
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { mock } from 'node:test'

export const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'minetrack-test-'))

process.chdir(tempDir)

// Wait for the process to exit since the logger opens minetrack.log in the background
process.on('exit', () => {
  process.chdir(os.tmpdir())
  fs.rmSync(tempDir, { recursive: true, force: true })
})

// Not a static import, those are evaluated before the working directory is changed
const { logger } = await import('../../lib/logger.ts')

export const logs: Array<{ level: string, args: unknown[] }> = []

mock.method(logger, 'log', (level: string, ...args: unknown[]) => {
  logs.push({ level, args })
  return logger
})
