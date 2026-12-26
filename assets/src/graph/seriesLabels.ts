import type uPlot from 'uplot'

import type { PlayerCount } from '../../../shared/protocol.ts'

const LABEL_FONT_SIZE = 14
const LABEL_GAP = 18
const LABEL_MARGIN = 12

// Number of failed pings after which a server is considered offline and loses its label
const MAX_MISSING_POINTS = 5

export interface SeriesLabel {
  text: string
  color: string
  // Vertical center
  y: number
}

// Moves labels down until they no longer overlap
// Those which would end up too far away from their line, or below the graph, are left out
export function layoutLabels (labels: SeriesLabel[], gap: number, bottom: number): SeriesLabel[] {
  const placed: SeriesLabel[] = []

  for (const label of labels.toSorted((a, b) => a.y - b.y)) {
    const previous = placed.at(-1)
    const y = previous ? Math.max(label.y, previous.y + gap) : label.y

    if (y - label.y <= gap && y <= bottom) {
      placed.push({ ...label, y })
    }
  }

  return placed
}

// Returns the last known player count at or shortly before the index
export function getLatestValue (playerCounts: ArrayLike<PlayerCount | undefined>, lastIdx: number): number | null {
  for (let i = lastIdx; i >= 0 && i > lastIdx - MAX_MISSING_POINTS; i--) {
    const value = playerCounts[i]

    if (typeof value === 'number') {
      return value
    }
  }

  return null
}

export function fitText (text: string, maxWidth: number, measure: (text: string) => number): string {
  if (measure(text) <= maxWidth) {
    return text
  }

  let end = text.length

  while (end > 1 && measure(`${text.slice(0, end)}...`) > maxWidth) {
    end--
  }

  return `${text.slice(0, end)}...`
}

interface SeriesLabelsOptions {
  // Ordered by serverId
  series: { name: string, color: string }[]
  fontFamily: string
  // Width reserved on the right of the plot, 0 if there is not enough space for labels
  getWidth: (plot: uPlot) => number
}

// Draws the name of each visible server next to the end of its line
export function seriesLabelsPlugin ({ series, fontFamily, getWidth }: SeriesLabelsOptions): uPlot.Plugin {
  return {
    hooks: {
      draw: plot => {
        const width = getWidth(plot)
        const lastIdx = plot.series[0]?.idxs?.[1]

        if (width === 0 || typeof lastIdx !== 'number') {
          return
        }

        const { ctx, bbox } = plot
        const ratio = window.devicePixelRatio

        const labels = series.flatMap(({ name, color }, serverId): SeriesLabel[] => {
          const playerCounts = plot.data[serverId + 1]
          const value = plot.series[serverId + 1]?.show && playerCounts ? getLatestValue(playerCounts, lastIdx) : null

          return value === null ? [] : [{ text: name, color, y: plot.valToPos(value, 'y', true) }]
        })

        ctx.save()
        ctx.font = `500 ${LABEL_FONT_SIZE * ratio}px ${fontFamily}`
        ctx.textAlign = 'left'
        ctx.textBaseline = 'middle'

        for (const { text, color, y } of layoutLabels(labels, LABEL_GAP * ratio, bbox.top + bbox.height)) {
          ctx.fillStyle = color
          ctx.fillText(
            fitText(text, (width - LABEL_MARGIN) * ratio, value => ctx.measureText(value).width),
            bbox.left + bbox.width + LABEL_MARGIN * ratio,
            y
          )
        }

        ctx.restore()
      }
    }
  }
}
