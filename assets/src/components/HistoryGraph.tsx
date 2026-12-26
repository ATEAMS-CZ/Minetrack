import { Fragment, memo, useEffect, useMemo, useRef } from 'react'
import uPlot from 'uplot'

import { alignGraphData, isZoomed } from '../graph/align.ts'
import { createHistoryGraphOptions, getHistoryPlotSize } from '../graph/options.ts'
import { getTooltipRows, tooltipPlugin } from '../graph/tooltipPlugin.ts'
import type { TooltipRow } from '../graph/tooltipPlugin.ts'
import type { HistoryGraphPayload } from '../../../shared/protocol.ts'
import type { Server } from '../state/types.ts'
import { formatNumber, formatTimestampSeconds } from '../util.ts'
import { FavoriteIcon } from './FavoriteIcon.tsx'
import { useTooltip } from './Tooltip.tsx'

const RESIZE_DELAY_MILLIS = 200

interface TooltipContentProps {
  rows: TooltipRow[]
  timestamp: number
}

function TooltipContent ({ rows, timestamp }: TooltipContentProps) {
  return (
    <>
      {rows.map(({ serverId, name, isFavorite, isClosest, playerCount }, i) => (
        <Fragment key={serverId}>
          {i > 0 && <br />}
          {isFavorite && <><FavoriteIcon isFavorite />{' '}</>}
          {isClosest ? <strong>{name}</strong> : name}: {formatNumber(playerCount)}
        </Fragment>
      ))}
      <br /><br />
      <strong>{formatTimestampSeconds(timestamp)}</strong>
    </>
  )
}

interface HistoryGraphProps {
  // Requested separately, null until it has been received
  history: HistoryGraphPayload | null
  // Ordered by serverId
  servers: Server[]
  visibleIds: number[]
  favoriteIds: number[]
}

export const HistoryGraph = memo(function HistoryGraph ({ history, servers, visibleIds, favoriteIds }: HistoryGraphProps) {
  const { show, hide } = useTooltip()

  const containerRef = useRef<HTMLDivElement>(null)
  const plotRef = useRef<uPlot>(null)

  const serverCount = servers.length
  const data = useMemo(() => {
    return history && alignGraphData(history.timestamps, history.graphData, serverCount)
  }, [history, serverCount])

  // The series only depend on the config, compare them by value since servers changes with every update
  const colorsKey = JSON.stringify(servers.map(server => server.color))
  const hasData = data !== null

  // Lets the plot, which outlives a single render, read the current props
  // This and the following effects are declared in the order they have to run in
  const latestRef = useRef({ data, servers, visibleIds, favoriteIds })

  useEffect(() => {
    latestRef.current = { data, servers, visibleIds, favoriteIds }
  }, [data, servers, visibleIds, favoriteIds])

  // Creates the plot again if hasData or colorsKey change, anything else is applied by the effects below
  useEffect(() => {
    const container = containerRef.current
    const { data, servers, visibleIds } = latestRef.current

    if (!container || !data) {
      return
    }

    const options = createHistoryGraphOptions({
      size: getHistoryPlotSize(window.innerWidth),
      series: servers.map(({ color, serverId }) => ({
        color,
        isVisible: visibleIds.includes(serverId)
      })),
      plugins: [
        tooltipPlugin({
          onHover: (plot, position, idx) => {
            const { servers, visibleIds, favoriteIds } = latestRef.current
            const timestamp = plot.data[0]?.[idx]

            if (timestamp === undefined) {
              hide()
              return
            }

            const rows = getTooltipRows({
              plot,
              idx,
              pixelRatio: window.devicePixelRatio,
              servers,
              visibleIds,
              favoriteIds
            })

            show({
              x: position.left,
              y: position.top,
              offsetX: 10,
              offsetY: 10,
              content: <TooltipContent rows={rows} timestamp={timestamp} />
            })
          },
          onLeave: hide
        })
      ]
    })

    // eslint-disable-next-line new-cap
    const plot = new uPlot(options, data, container)
    plotRef.current = plot

    // Resize once no resize events have been fired for some duration of time
    // This prevents burning CPU time for multiple, rapid resize events
    let resizeTimeout: ReturnType<typeof setTimeout> | undefined

    const handleResize = () => {
      clearTimeout(resizeTimeout)
      resizeTimeout = setTimeout(() => plot.setSize(getHistoryPlotSize(window.innerWidth)), RESIZE_DELAY_MILLIS)
    }

    window.addEventListener('resize', handleResize)

    return () => {
      window.removeEventListener('resize', handleResize)
      clearTimeout(resizeTimeout)
      plotRef.current = null
      plot.destroy()
    }
  }, [hasData, colorsKey, show, hide])

  useEffect(() => {
    const plot = plotRef.current

    // A plot which was just created already has the data
    if (!plot || !data || plot.data === data) {
      return
    }

    if (isZoomed(plot)) {
      // Keep the selected time range, only redraw it using the new data
      plot.setData(data, false)
      plot.redraw()
    } else {
      plot.setData(data)
    }
  }, [data])

  useEffect(() => {
    const plot = plotRef.current

    if (!plot) {
      return
    }

    plot.series.forEach((series, i) => {
      // The first series are the timestamps
      if (i === 0) {
        return
      }

      const isVisible = visibleIds.includes(i - 1)

      if (series.show !== isVisible) {
        plot.setSeries(i, { show: isVisible })
      }
    })
  }, [visibleIds])

  return <div id='big-graph' ref={containerRef} />
})
