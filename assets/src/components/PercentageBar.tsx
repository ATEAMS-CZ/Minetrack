import { memo } from 'react'
import type { MouseEvent } from 'react'

import type { Ranks, Server } from '../state/types.ts'
import { formatNumber, formatPercent } from '../util.ts'
import { useTooltip } from './Tooltip.tsx'

interface PercentageBarProps {
  servers: Server[]
  ranks: Ranks
  totalPlayerCount: number
}

interface Part {
  server: Server
  // Both are percentages of the entire bar
  left: number
  width: number
}

const toPercentage = (value: number) => `${value.toFixed(4)}%`

function getParts (servers: Server[], totalPlayerCount: number): Part[] {
  const parts: Part[] = []

  let left = 0

  for (const server of servers.toSorted((a, b) => a.playerCount - b.playerCount)) {
    const width = totalPlayerCount > 0 ? (server.playerCount / totalPlayerCount) * 100 : 0

    parts.push({ server, left, width })

    left += width
  }

  // The parts are positioned absolutely, so keep the elements themselves in a fixed order
  // Otherwise React would move the hovered element whenever the player counts change order
  return parts.sort((a, b) => a.server.serverId - b.server.serverId)
}

export const PercentageBar = memo(function PercentageBar ({ servers, ranks, totalPlayerCount }: PercentageBarProps) {
  const tooltip = useTooltip()

  const handleMouseEnter = (event: MouseEvent<HTMLElement>, server: Server) => {
    const part = event.currentTarget
    const bar = part.parentElement
    const rank = ranks[server.serverId]

    if (!bar) {
      return
    }

    tooltip.show({
      x: part.offsetLeft,
      y: part.offsetTop,
      offsetX: 10,
      offsetY: bar.offsetTop + bar.offsetHeight + 10,
      content: (
        <>
          {rank !== undefined && `#${rank + 1} `}{server.name}<br />
          {formatNumber(server.playerCount)} Players<br />
          <strong>{formatPercent(server.playerCount, totalPlayerCount)}</strong>
        </>
      )
    })
  }

  return (
    <div id='perc-bar' aria-hidden='true'>
      {getParts(servers, totalPlayerCount).map(({ server, left, width }) => (
        <div
          key={server.serverId}
          className='perc-bar-part'
          style={{ backgroundColor: server.color, left: toPercentage(left), width: toPercentage(width) }}
          onMouseEnter={event => handleMouseEnter(event, server)}
          onMouseLeave={tooltip.hide}
        />
      ))}
    </div>
  )
})
