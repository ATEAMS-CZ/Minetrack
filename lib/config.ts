import fs from 'node:fs'
import path from 'node:path'

import type { ServerType } from '../shared/protocol.ts'

import { logger } from './logger.ts'
import { ROOT_DIR } from './paths.ts'

// All durations are in milliseconds
interface ConfigFile {
  site: {
    ip: string
    port: number
  }
  rates: {
    pingAll: number
    connectTimeout: number
  }
  graphDuration: number
  // Defaults to graphDuration in hours, e.g. "24h"
  graphDurationLabel?: string
  serverGraphDuration?: number
  logToDatabase?: boolean
  logFailedPings?: boolean
  createDailyDatabaseCopy?: boolean
  // 0 disables skipping SRV lookups of servers without SRV records
  skipSrvTimeout?: number
  oldPingsCleanup?: {
    enabled?: boolean
    interval?: number
  }
}

interface Config extends ConfigFile {
  serverGraphDuration: number
}

interface ServersFileEntry {
  name: string
  ip: string
  port?: number
  type: string
  color?: string
  // File name of a custom favicon within favicons/
  favicon?: string
}

export interface ServerEntry extends ServersFileEntry {
  type: ServerType
}

interface MinecraftVersion {
  name: string
  protocolId: number
}

// Not imported as modules, they have to remain editable without compiling Minetrack again
function readJson (fileName: string) {
  return JSON.parse(fs.readFileSync(path.join(ROOT_DIR, fileName), 'utf8'))
}

function parseConfig (file: ConfigFile): Config {
  if (!file.serverGraphDuration) {
    logger.log('warn', '"serverGraphDuration" is not defined in config.json - defaulting to 3 minutes!')
  }

  return {
    ...file,
    serverGraphDuration: file.serverGraphDuration || 3 * 60 * 10000
  }
}

function parseServers (entries: ServersFileEntry[]): ServerEntry[] {
  return entries.map(entry => {
    const { type } = entry

    if (type !== 'PC' && type !== 'PE') {
      throw new Error('Unsupported type: ' + type)
    }

    return { ...entry, type }
  })
}

export const config = parseConfig(readJson('config.json'))

export const servers = parseServers(readJson('servers.json'))

// Minecraft Bedrock Edition does not have protocol versions
export const minecraftVersions: Record<'PC', MinecraftVersion[]> = readJson('minecraft_versions.json')
