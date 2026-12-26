import { memo } from 'react'

import { formatNumber } from '../util.ts'

import { ControlsIcon, SortIcon } from './Icons.tsx'

import LOGO from '../../images/logo.svg?no-inline'

interface HeaderProps {
  totalPlayerCount: number
  serverCount: number
  sortName: string
  onSort: () => void
  hasGraph: boolean
  isGraphLoaded: boolean
  isDrawerOpen: boolean
  onToggleDrawer: () => void
}

export const Header = memo(function Header ({ totalPlayerCount, serverCount, sortName, onSort, hasGraph, isGraphLoaded, isDrawerOpen, onToggleDrawer }: HeaderProps) {
  return (
    <header>
      <div className='brand'>
        <img className='logo' src={LOGO} alt='' />
        <div>
          <h1>Minetrack</h1>
          <p>
            <strong>{formatNumber(totalPlayerCount)}</strong> players on <strong>{serverCount}</strong> Minecraft servers
          </p>
        </div>
      </div>

      <div className='actions'>
        <button type='button' className='button' onClick={onSort}>
          <SortIcon />
          <span>Sort by <strong>{sortName}</strong></span>
        </button>

        {/* There is nothing to control until the graph has loaded, but reserve the space so the header does not shift */}
        {hasGraph && (
          <button
            type='button'
            className='button'
            style={{ visibility: isGraphLoaded ? 'visible' : 'hidden' }}
            aria-expanded={isDrawerOpen}
            onClick={onToggleDrawer}
          >
            <ControlsIcon />
            Graph controls
          </button>
        )}
      </div>
    </header>
  )
})
