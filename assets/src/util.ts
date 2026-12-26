import type { PlayerCount } from '../../shared/protocol.ts'

// Minecraft Java Edition default server port: 25565
// Minecraft Bedrock Edition default server port: 19132
const MINECRAFT_DEFAULT_PORTS = [25565, 19132]

export function formatMinecraftServerAddress (ip: string, port?: number): string {
  if (port && !MINECRAFT_DEFAULT_PORTS.includes(port)) {
    return `${ip}:${port}`
  }
  return ip
}

// Detect gaps in versions by matching their indexes to knownVersions
export function formatMinecraftVersions (versions?: readonly number[], knownVersions?: readonly string[]): string | undefined {
  if (!versions?.length || !knownVersions?.length) {
    return
  }

  const versionGroups: Array<{ first: number, last: number }> = []

  for (const version of versions) {
    const versionGroup = versionGroups.at(-1)

    if (versionGroup && version - versionGroup.last === 1) {
      versionGroup.last = version
    } else {
      versionGroups.push({ first: version, last: version })
    }
  }

  // Remap the indexes of each group into named versions
  // A group may contain a single version, only use its name to avoid version labels like 1.0-1.0
  return versionGroups
    .map(({ first, last }) => first === last ? knownVersions[first] : `${knownVersions[first]}-${knownVersions[last]}`)
    .join(', ')
}

export function formatTimestampSeconds (secs: number): string {
  return new Date(secs * 1000).toLocaleTimeString()
}

export function formatDate (secs: number): string {
  return new Date(secs * 1000).toLocaleDateString()
}

// Does not depend on the locale or timezone, the server and the browser always render the same value
export function formatDateUtc (secs: number): string {
  const date = new Date(secs * 1000)
  return Number.isNaN(date.getTime()) ? '' : date.toISOString().slice(0, 10)
}

export function formatPercent (x: number, over: number): string {
  const val = Math.round((x / over) * 100 * 10) / 10
  return `${val}%`
}

export function formatNumber (x: PlayerCount | undefined): string {
  if (typeof x !== 'number') {
    return '-'
  } else {
    return x.toString().replace(/\B(?=(\d{3})+(?!\d))/g, ',')
  }
}

export function isEqualArray<T> (a: readonly T[], b: readonly T[]): boolean {
  return a.length === b.length && a.every((value, i) => value === b[i])
}
