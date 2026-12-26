import type uPlot from 'uplot'

import type { Server } from '../state/types.ts'

export interface TooltipPosition {
  left: number
  top: number
}

// The parts of uPlot required to follow its cursor
export interface HoverablePlot {
  cursor: Pick<uPlot.Cursor, 'left' | 'top' | 'idx'>
  over: {
    addEventListener (type: 'mouseenter' | 'mouseleave', listener: () => void): void
    getBoundingClientRect (): Pick<DOMRect, 'left' | 'top'>
  }
}

interface TooltipPluginOptions<Plot extends HoverablePlot> {
  // Called with the page position of the cursor and the index of the hovered point
  onHover: (plot: Plot, position: TooltipPosition, idx: number) => void
  // Called once there is nothing to show anymore
  onLeave: () => void
}

// Shared by all plots since there is only a single tooltip
// Sorting the server list moves plots away from below the mouse without firing a mouseleave event,
// they have to lose the tooltip as soon as the mouse enters another plot
let hoveredPlot: HoverablePlot | null = null

export function tooltipPlugin<Plot extends HoverablePlot = uPlot> ({ onHover, onLeave }: TooltipPluginOptions<Plot>) {
  const leave = (plot: Plot) => {
    if (hoveredPlot === plot) {
      hoveredPlot = null
      onLeave()
    }
  }

  return {
    hooks: {
      init: (plot: Plot) => {
        plot.over.addEventListener('mouseenter', () => {
          hoveredPlot = plot
        })
        plot.over.addEventListener('mouseleave', () => leave(plot))
      },
      setCursor: (plot: Plot) => {
        // Plots with a synced cursor receive this event too, but only the one below the mouse owns the tooltip
        if (hoveredPlot !== plot) {
          return
        }

        const { left = 0, top = 0, idx } = plot.cursor

        if (typeof idx !== 'number') {
          onLeave()
          return
        }

        const bounds = plot.over.getBoundingClientRect()

        onHover(plot, {
          left: bounds.left + left + window.scrollX,
          top: bounds.top + top + window.scrollY
        }, idx)
      },
      // The mouse never leaves an element which is removed, do not leave its tooltip behind
      destroy: leave
    }
  }
}

// The parts of uPlot required to find the series closest to its cursor
export interface SeriesPlot extends Pick<uPlot, 'data' | 'scales'> {
  bbox: Pick<uPlot.BBox, 'height'>
  cursor: Pick<uPlot.Cursor, 'top'>
  series: Pick<uPlot.Series, 'scale' | 'show'>[]
}

// Returns the index of the visible series drawn closest to the cursor at the data index, or -1 if there is none
export function getClosestSeriesIndex (plot: SeriesPlot, idx: number, pixelRatio: number): number {
  let closestSeriesIndex = -1
  let closestSeriesDist = Number.MAX_VALUE

  const plotHeight = plot.bbox.height / pixelRatio
  const cursorTop = plot.cursor.top ?? 0

  plot.series.forEach((series, i) => {
    // The first series are the timestamps
    if (i === 0 || !series.show) {
      return
    }

    const point = plot.data[i]?.[idx]
    const { min, max } = plot.scales[series.scale ?? 'y'] ?? {}

    if (typeof point === 'number' && typeof min === 'number' && typeof max === 'number') {
      const posY = (1 - ((point - min) / (max - min))) * plotHeight

      const dist = Math.abs(posY - cursorTop)

      if (dist < closestSeriesDist) {
        closestSeriesIndex = i
        closestSeriesDist = dist
      }
    }
  })

  return closestSeriesIndex
}

export interface TooltipRow {
  serverId: number
  name: string
  isFavorite: boolean
  isClosest: boolean
  playerCount: number | null | undefined
}

interface TooltipRowsOptions {
  plot: SeriesPlot
  idx: number
  pixelRatio: number
  servers: Pick<Server, 'serverId' | 'name'>[]
  visibleIds: number[]
  favoriteIds: number[]
}

// Builds the tooltip rows of all visible servers, favorites first, then sorted by name
export function getTooltipRows ({ plot, idx, pixelRatio, servers, visibleIds, favoriteIds }: TooltipRowsOptions): TooltipRow[] {
  const closestSeriesIndex = getClosestSeriesIndex(plot, idx, pixelRatio)

  return servers
    .filter(server => visibleIds.includes(server.serverId))
    .map(server => ({
      serverId: server.serverId,
      name: server.name,
      isFavorite: favoriteIds.includes(server.serverId),
      isClosest: closestSeriesIndex === server.serverId + 1,
      playerCount: plot.data[server.serverId + 1]?.[idx]
    }))
    .sort((a, b) => {
      if (a.isFavorite !== b.isFavorite) {
        return a.isFavorite ? -1 : 1
      } else {
        return a.name.localeCompare(b.name)
      }
    })
}
