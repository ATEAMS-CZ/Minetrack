import { memo } from 'react'

import type { PublicServerData } from '../../../shared/protocol.ts'
import type { ShowType } from '../state/types.ts'

interface GraphControlsProps {
  // The index is the serverId
  servers: PublicServerData[]
  visibleIds: number[]
  isOpen: boolean
  onSetVisible: (serverId: number, visible: boolean) => void
  onShowServers: (show: ShowType) => void
}

function sortByName (servers: PublicServerData[]) {
  return servers
    .map(({ name, color }, serverId) => ({ name, color, serverId }))
    .sort((a, b) => a.name < b.name ? -1 : Number(a.name > b.name))
}

export const GraphControls = memo(function GraphControls ({ servers, visibleIds, isOpen, onSetVisible, onShowServers }: GraphControlsProps) {
  if (!isOpen) {
    return null
  }

  return (
    <section id='graph-controls' aria-label='Graph controls'>
      <div className='checkboxes'>
        {sortByName(servers).map(({ name, color, serverId }) => (
          <label key={serverId}>
            <input
              type='checkbox'
              style={{ accentColor: color }}
              checked={visibleIds.includes(serverId)}
              onChange={event => onSetVisible(serverId, event.target.checked)}
            />
            <span>{name}</span>
          </label>
        ))}
      </div>

      <div className='actions'>
        <button type='button' className='button' onClick={() => onShowServers('all')}>Show all</button>
        <button type='button' className='button' onClick={() => onShowServers('none')}>Hide all</button>
        <button type='button' className='button' onClick={() => onShowServers('favorites')}>Only favorites</button>
      </div>
    </section>
  )
})
