import { memo, useEffect, useMemo, useRef } from 'react'
import uPlot from 'uplot'

import type { GraphData } from '../graph/align.ts'
import { observeWidth } from '../graph/observeWidth.ts'
import { createServerGraphOptions, getServerPlotSize } from '../graph/options.ts'
import { tooltipPlugin } from '../graph/tooltipPlugin.ts'
import type { ServerGraphData } from '../state/types.ts'
import { formatNumber, formatTimestampSeconds } from '../util.ts'
import { useTooltip } from './Tooltip.tsx'

interface ServerGraphProps {
  graph: ServerGraphData
  color: string
}

export const ServerGraph = memo(function ServerGraph ({ graph, color }: ServerGraphProps) {
  const { show, hide } = useTooltip()

  const containerRef = useRef<HTMLDivElement>(null)
  const plotRef = useRef<uPlot>(null)

  const data = useMemo<GraphData>(() => [graph.timestamps, graph.playerCounts], [graph])
  const latestDataRef = useRef(data)

  // Declared before the effect creating the plot, so that a new plot always starts with the latest data
  useEffect(() => {
    latestDataRef.current = data
    plotRef.current?.setData(data)
  }, [data])

  useEffect(() => {
    const container = containerRef.current

    if (!container) {
      return
    }

    const options = createServerGraphOptions({
      width: container.clientWidth,
      color,
      plugins: [
        tooltipPlugin({
          onHover: (plot, position, idx) => {
            const timestamp = plot.data[0]?.[idx]
            const playerCount = plot.data[1]?.[idx]

            if (timestamp === undefined || typeof playerCount !== 'number') {
              hide()
              return
            }

            show({
              x: position.left,
              y: position.top,
              offsetX: 10,
              offsetY: 10,
              content: <>{formatNumber(playerCount)} Players<br />{formatTimestampSeconds(timestamp)}</>
            })
          },
          onLeave: hide
        })
      ]
    })

    // eslint-disable-next-line new-cap
    const plot = new uPlot(options, latestDataRef.current, container)
    plotRef.current = plot

    const stopObserving = observeWidth(container, width => plot.setSize(getServerPlotSize(width)))

    return () => {
      stopObserving()
      plotRef.current = null
      plot.destroy()
    }
  }, [color, show, hide])

  return <div className='server-graph' ref={containerRef} />
})
