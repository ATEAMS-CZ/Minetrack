import { memo } from 'react'

import { formatNumber } from '../util.ts'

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
      <div className='header-possible-row-break column-left'>
        <img className='logo-image' src={LOGO} alt='' />{' '}
        <h1 className='logo-text'>Minetrack</h1>
        <p className='logo-status'>
          Counting <span className='global-stat' id='stat_totalPlayers'>{formatNumber(totalPlayerCount)}</span> players on <span className='global-stat' id='stat_networks'>{serverCount}</span> Minecraft servers.
        </p>
      </div>

      <div className='header-possible-row-break column-right'>
        <button type='button' id='sort-by' className='header-button header-button-single' onClick={onSort}>
          <span className='header-button-content'>
            <span className='icon-sort-amount-desc' aria-hidden='true' /> Sort By<br /><strong id='sort-by-text'>{sortName}</strong>
          </span>
        </button>

        {hasGraph && (
          <>
            {' '}
            {/* There is nothing to control until the graph has loaded, but reserve the space so the header does not shift */}
            <button
              type='button'
              id='settings-toggle'
              className='header-button header-button-single'
              style={{ marginLeft: '20px', visibility: isGraphLoaded ? 'visible' : 'hidden' }}
              aria-expanded={isDrawerOpen}
              onClick={onToggleDrawer}
            >
              <span className='header-button-content'>
                <span className='icon-gears' aria-hidden='true' /> Graph Controls
              </span>
            </button>
          </>
        )}
      </div>
    </header>
  )
})
