import { memo } from 'react'
import type { ReactNode } from 'react'

import type { PlayerCountRecord } from '../../../shared/protocol.ts'
import { useHydrated } from '../hooks/useHydrated.ts'
import type { HighlightedValue, Server } from '../state/types.ts'
import { formatDate, formatDateUtc, formatMinecraftServerAddress, formatMinecraftVersions, formatNumber, formatTimestampSeconds } from '../util.ts'

import { FavoriteIcon } from './FavoriteIcon.tsx'
import { ServerGraph } from './ServerGraph.tsx'

// Not inlined since it is repeated for every server without a favicon
import MISSING_FAVICON from '../../images/missing_favicon.svg?no-inline'

interface LabeledValueProps {
  label: string
  title?: string
  isHighlighted: boolean
  children: ReactNode
}

function LabeledValue ({ label, title, isHighlighted, children }: LabeledValueProps) {
  return (
    <span className={isHighlighted ? 'server-highlighted-label' : 'server-label'}>
      {`${label}: `}<span className={isHighlighted ? 'server-highlighted-value' : 'server-value'} title={title}>{children}</span>
    </span>
  )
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
    <LabeledValue
      label={`${graphDurationLabel} Peak`}
      title={peakData && isHydrated ? `At ${formatTimestampSeconds(peakData.timestamp)}` : undefined}
      isHighlighted={isHighlighted}
    >
      {formatNumber(peakData?.playerCount)}
    </LabeledValue>
  )
}

interface RecordValueProps {
  recordData?: PlayerCountRecord
  isHighlighted: boolean
}

function RecordValue ({ recordData, isHighlighted }: RecordValueProps) {
  const isHydrated = useHydrated()

  let text = formatNumber(recordData?.playerCount)
  let title: string | undefined

  if (recordData && recordData.timestamp > 0) {
    const { timestamp } = recordData

    text += ` (${isHydrated ? formatDate(timestamp) : formatDateUtc(timestamp)})`

    if (isHydrated) {
      title = `At ${formatDate(timestamp)} ${formatTimestampSeconds(timestamp)}`
    }
  }

  return <LabeledValue label='Record' title={title} isHighlighted={isHighlighted}>{text}</LabeledValue>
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
  const { serverId, name, ip, port, favicon, versions, recordData, peakData, error, displayedPlayerCount, graph } = server

  const isPeakHighlighted = highlightedValue === 'peak'
  const isRecordHighlighted = highlightedValue === 'record'

  return (
    <div className='server'>
      <div className='column column-favicon'>
        <img className='server-favicon' src={favicon || MISSING_FAVICON} title={`${name}\n${formatMinecraftServerAddress(ip, port)}`} alt='' />
        <span className='server-rank'>{rank !== undefined && `#${rank + 1}`}</span>
      </div>
      <div className='column column-status'>
        <h3 className='server-name'>
          <FavoriteIcon isFavorite={isFavorite} label={`Favorite ${name}`} onClick={() => onToggleFavorite(serverId)} /> {name}
        </h3>
        {error !== null
          ? <span className='server-error'>{error}</span>
          : <LabeledValue label='Players' isHighlighted={highlightedValue === 'player-count'}>{formatNumber(displayedPlayerCount)}</LabeledValue>}
        {(peakData || isPeakHighlighted) && <PeakValue peakData={peakData} graphDurationLabel={graphDurationLabel} isHighlighted={isPeakHighlighted} />}
        {(recordData || isRecordHighlighted) && <RecordValue recordData={recordData} isHighlighted={isRecordHighlighted} />}
        {versions && <span className='server-label'>{formatMinecraftVersions(versions, knownVersions)}</span>}
      </div>
      <ServerGraph graph={graph} />
    </div>
  )
})
