import { useCallback, useEffect, useMemo, useState } from 'react'

import type { InitPayload } from '../../shared/protocol.ts'
import { useMinetrack } from './hooks/useMinetrack.ts'
import { getOrderedServers, getSortOption, getTotalPlayerCount, isFavorite, isServerVisible } from './state/selectors.ts'
import type { ShowType } from './state/types.ts'

import { Footer } from './components/Footer.tsx'
import { GraphControls } from './components/GraphControls.tsx'
import { Header } from './components/Header.tsx'
import { HistoryGraph } from './components/HistoryGraph.tsx'
import { PercentageBar } from './components/PercentageBar.tsx'
import { ServerList } from './components/ServerList.tsx'
import { StatusOverlay } from './components/StatusOverlay.tsx'
import { TooltipProvider, useTooltip } from './components/Tooltip.tsx'

interface AppProps {
  // Only known when the page has been rendered by the server
  initPayload: InitPayload | null
}

export function App ({ initPayload }: AppProps) {
  return (
    <TooltipProvider>
      <Minetrack initPayload={initPayload} />
    </TooltipProvider>
  )
}

// The state is replaced on every ping, but these ids rarely change
// Reuse the previous array while its contents are equal so memoized children can skip rendering
function useStableIds (ids: number[]): number[] {
  const key = ids.join(',')

  return useMemo(() => key === '' ? [] : key.split(',').map(Number), [key])
}

function Minetrack ({ initPayload }: AppProps) {
  const [state, dispatch] = useMinetrack(initPayload)
  const tooltip = useTooltip()

  // Kept here, instead of in GraphControls, so an open drawer is still open after a reconnect
  const [isDrawerOpen, setDrawerOpen] = useState(false)

  const { isReady, servers, ranks, history } = state

  const visibleIds = useStableIds(servers.filter(server => isServerVisible(state, server)).map(server => server.serverId))
  const favoriteIds = useStableIds(servers.filter(server => isFavorite(state, server)).map(server => server.serverId))

  // The hovered element is removed on disconnect, which does not fire a mouseleave event
  useEffect(() => {
    if (!isReady) {
      tooltip.hide()
    }
  }, [isReady, tooltip])

  const handleSort = useCallback(() => dispatch({ type: 'cycleSort' }), [dispatch])
  const handleToggleDrawer = useCallback(() => setDrawerOpen(isOpen => !isOpen), [])
  const handleToggleFavorite = useCallback((serverId: number) => dispatch({ type: 'toggleFavorite', serverId }), [dispatch])
  const handleSetVisible = useCallback((serverId: number, visible: boolean) => dispatch({ type: 'setServerVisible', serverId, visible }), [dispatch])
  const handleShowServers = useCallback((show: ShowType) => dispatch({ type: 'showServers', show }), [dispatch])

  if (!state.isReady) {
    return <StatusOverlay caption={state.caption} />
  }

  const { config } = state
  const sortOption = getSortOption(state)
  const totalPlayerCount = getTotalPlayerCount(state)

  return (
    <>
      <div id='push'>
        <PercentageBar servers={servers} ranks={ranks} totalPlayerCount={totalPlayerCount} />

        <Header
          totalPlayerCount={totalPlayerCount}
          serverCount={servers.length}
          sortName={sortOption.name}
          onSort={handleSort}
          hasGraph={config.isGraphVisible}
          isGraphLoaded={history !== null}
          isDrawerOpen={isDrawerOpen}
          onToggleDrawer={handleToggleDrawer}
        />

        {config.isGraphVisible && (
          <>
            <HistoryGraph history={history} servers={servers} visibleIds={visibleIds} favoriteIds={favoriteIds} />

            <GraphControls
              servers={config.servers}
              visibleIds={visibleIds}
              isOpen={isDrawerOpen && history !== null}
              onSetVisible={handleSetVisible}
              onShowServers={handleShowServers}
            />
          </>
        )}

        <ServerList
          servers={getOrderedServers(state)}
          ranks={ranks}
          favoriteIds={favoriteIds}
          highlightedValue={sortOption.highlightedValue}
          graphDurationLabel={config.graphDurationLabel}
          minecraftVersions={config.minecraftVersions}
          onToggleFavorite={handleToggleFavorite}
        />
      </div>

      <Footer />
    </>
  )
}
