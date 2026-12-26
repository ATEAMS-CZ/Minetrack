import { memo } from 'react'
import type { ReactNode } from 'react'

import type { PlayerCountRecord } from '../../../shared/protocol.ts'
import { useHydrated } from '../hooks/useHydrated.ts'
import type { HighlightedValue, Server } from '../state/types.ts'
import { formatDate, formatDateUtc, formatMinecraftServerAddress, formatMinecraftVersions, formatNumber, formatTimestampSeconds } from '../util.ts'

import { FavoriteIcon } from './FavoriteIcon.tsx'
import { ServerGraph } from './ServerGraph.tsx'

interface StatProps {
  title?: string
  isHighlighted: boolean
  children: ReactNode
}

function Stat ({ title, isHighlighted, children }: StatProps) {
  return <div className={isHighlighted ? 'stat is-highlighted' : 'stat'} title={title}>{children}</div>
}

// Without any data the highlighted value is still shown, as a placeholder
interface PeakValueProps {
  peakData?: PlayerCountRecord
  graphDurationLabel: string
  isHighlighted: boolean
}

function PeakValue ({ peakData, graphDurationLabel, isHighlighted }: PeakValueProps) {
  const isHydrated = useHydrated()

  return (
    <Stat title={peakData && isHydrated ? `At ${formatTimestampSeconds(peakData.timestamp)}` : undefined} isHighlighted={isHighlighted}>
      {`${graphDurationLabel} peak `}<strong>{formatNumber(peakData?.playerCount)}</strong>
    </Stat>
  )
}

interface RecordValueProps {
  recordData?: PlayerCountRecord
  isHighlighted: boolean
}

function RecordValue ({ recordData, isHighlighted }: RecordValueProps) {
  const isHydrated = useHydrated()

  let date: string | undefined
  let title: string | undefined

  if (recordData && recordData.timestamp > 0) {
    const { timestamp } = recordData

    date = isHydrated ? formatDate(timestamp) : formatDateUtc(timestamp)

    if (isHydrated) {
      title = `At ${date} ${formatTimestampSeconds(timestamp)}`
    }
  }

  return (
    <Stat title={title} isHighlighted={isHighlighted}>
      Record <strong>{formatNumber(recordData?.playerCount)}</strong>{date && `, ${date}`}
    </Stat>
  )
}

interface ServerRowProps {
  server: Server
  // Not defined until the servers have been sorted
  rank: number | undefined
  isFavorite: boolean
  highlightedValue: HighlightedValue
  graphDurationLabel: string
  knownVersions: string[] | undefined
  onToggleFavorite: (serverId: number) => void
}

export const ServerRow = memo(function ServerRow ({ server, rank, isFavorite, highlightedValue, graphDurationLabel, knownVersions, onToggleFavorite }: ServerRowProps) {
  const { serverId, name, ip, port, color, favicon, versions, recordData, peakData, error, displayedPlayerCount, graph } = server

  const isPeakHighlighted = highlightedValue === 'peak'
  const isRecordHighlighted = highlightedValue === 'record'

  return (
    <article className='server'>
      <div className='server-icon' title={`${name}\n${formatMinecraftServerAddress(ip, port)}`}>
        {favicon
          ? <img src={favicon} alt='' />
          : <span className='server-initial' style={{ color }} aria-hidden='true'>{name.charAt(0)}</span>}
        {rank !== undefined && <span className='server-rank'>{`#${rank + 1}`}</span>}
      </div>
      <div className='server-status'>
        <h2>
          <span>{name}</span>
          <FavoriteIcon isFavorite={isFavorite} label={`Favorite ${name}`} onClick={() => onToggleFavorite(serverId)} />
        </h2>
        {error !== null
          ? <div className='server-error'>{error}</div>
          : <div className='server-players'><strong>{formatNumber(displayedPlayerCount)}</strong> players</div>}
        {(peakData || isPeakHighlighted) && <PeakValue peakData={peakData} graphDurationLabel={graphDurationLabel} isHighlighted={isPeakHighlighted} />}
        {(recordData || isRecordHighlighted) && <RecordValue recordData={recordData} isHighlighted={isRecordHighlighted} />}
        {versions && <div className='stat'>{formatMinecraftVersions(versions, knownVersions)}</div>}
      </div>
      <ServerGraph graph={graph} color={color} />
    </article>
  )
})
