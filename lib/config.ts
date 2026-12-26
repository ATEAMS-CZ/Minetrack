import type { ServerType } from '../shared/protocol.ts'

import configJson from '../config.json' with { type: 'json' }
import serversJson from '../servers.json' with { type: 'json' }
import minecraftVersionsJson from '../minecraft_versions.json' with { type: 'json' }

import { logger } from './logger.ts'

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

export const config = parseConfig(configJson)

export const servers = parseServers(serversJson)

// Minecraft Bedrock Edition does not have protocol versions
export const minecraftVersions: Record<'PC', MinecraftVersion[]> = minecraftVersionsJson
