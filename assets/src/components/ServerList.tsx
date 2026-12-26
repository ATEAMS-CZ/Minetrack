import type { PublicConfig } from '../../../shared/protocol.ts'
import type { HighlightedValue, Ranks, Server } from '../state/types.ts'

import { ServerRow } from './ServerRow.tsx'

interface ServerListProps {
  // In the order they are displayed
  servers: Server[]
  ranks: Ranks
  favoriteIds: number[]
  highlightedValue: HighlightedValue
  graphDurationLabel: string
  minecraftVersions: PublicConfig['minecraftVersions']
  onToggleFavorite: (serverId: number) => void
}

export function ServerList ({ servers, ranks, favoriteIds, highlightedValue, graphDurationLabel, minecraftVersions, onToggleFavorite }: ServerListProps) {
  return (
    <div id='server-list'>
      {servers.map(server => (
        <ServerRow
          key={server.serverId}
          server={server}
          rank={ranks[server.serverId]}
          isFavorite={favoriteIds.includes(server.serverId)}
          highlightedValue={highlightedValue}
          graphDurationLabel={graphDurationLabel}
          knownVersions={minecraftVersions[server.type]}
          onToggleFavorite={onToggleFavorite}
        />
      ))}
    </div>
  )
}
