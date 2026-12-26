import { memo } from 'react'

import type { PublicServerData } from '../../../shared/protocol.ts'
import type { ShowType } from '../state/types.ts'

const CHECKBOXES_PER_ROW = 6

interface GraphControlsProps {
  // The index is the serverId
  servers: PublicServerData[]
  visibleIds: number[]
  isOpen: boolean
  onSetVisible: (serverId: number, visible: boolean) => void
  onShowServers: (show: ShowType) => void
}

function getRows (servers: PublicServerData[]) {
  const sortedServers = servers
    .map(({ name }, serverId) => ({ name, serverId }))
    .sort((a, b) => a.name < b.name ? -1 : Number(a.name > b.name))

  const rows: Array<typeof sortedServers> = []

  for (let i = 0; i < sortedServers.length; i += CHECKBOXES_PER_ROW) {
    rows.push(sortedServers.slice(i, i + CHECKBOXES_PER_ROW))
  }

  return rows
}

export const GraphControls = memo(function GraphControls ({ servers, visibleIds, isOpen, onSetVisible, onShowServers }: GraphControlsProps) {
  return (
    <div id='big-graph-controls'>
      {isOpen && (
        <div id='big-graph-controls-drawer'>
          <div id='big-graph-checkboxes'>
            <table role='presentation'>
              <tbody>
                {getRows(servers).map((row, rowIndex) => (
                  <tr key={rowIndex}>
                    {row.map(({ name, serverId }) => (
                      <td key={serverId}>
                        <label>
                          <input
                            type='checkbox'
                            className='graph-control'
                            checked={visibleIds.includes(serverId)}
                            onChange={event => onSetVisible(serverId, event.target.checked)}
                          />
                          {` ${name}`}
                        </label>
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <span className='graph-controls-setall'>
            <button type='button' className='button graph-controls-show' onClick={() => onShowServers('all')}><span className='icon-eye' aria-hidden='true' /> Show All</button>{' '}
            <button type='button' className='button graph-controls-show' onClick={() => onShowServers('none')}><span className='icon-eye-slash' aria-hidden='true' /> Hide All</button>{' '}
            <button type='button' className='button graph-controls-show' onClick={() => onShowServers('favorites')}><span className='icon-star' aria-hidden='true' /> Only Favorites</button>
          </span>
        </div>
      )}
    </div>
  )
})
