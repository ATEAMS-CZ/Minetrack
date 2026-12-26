import type uPlot from 'uplot'

import { RelativeScale } from '../scale.ts'
import type { ScaledRange } from '../scale.ts'

export const FONT_FAMILY = '"Schibsted Grotesk", "Helvetica Neue", Arial, sans-serif'

const FONT = `13px ${FONT_FAMILY}`
const AXIS_COLOR = '#A5A49E'
const GRID_COLOR = '#2E2F32'

const HISTORY_HEIGHT = 380
const SERVER_HEIGHT = 70

const SINGLE_POINT_RANGE_SECONDS = 60 * 60

// Space for the names next to the lines, only used if the graph itself remains large enough
const LABELS_WIDTH = 144
const LABELS_MIN_PLOT_WIDTH = 640

const HISTORY_TICK_COUNT = 10
const HISTORY_MAX_FACTOR = 4

const SERVER_TICK_COUNT = 4

interface PlotSize {
  width: number
  height: number
}

interface GraphSeries {
  color: string
  isVisible: boolean
}

interface HistoryGraphOptions {
  size: PlotSize
  // Ordered by serverId
  series: GraphSeries[]
  plugins: uPlot.Plugin[]
}

interface ServerGraphOptions {
  width: number
  color: string
  plugins: uPlot.Plugin[]
}

// The parts of uPlot required to compute the scale of a graph
type ServerPlot = Pick<uPlot, 'data'>

interface HistoryPlot extends ServerPlot {
  series: Pick<uPlot.Series, 'show'>[]
}

export function getHistoryPlotSize (width: number): PlotSize {
  return { width, height: HISTORY_HEIGHT }
}

export function getServerPlotSize (width: number): PlotSize {
  return { width, height: SERVER_HEIGHT }
}

export function getLabelsWidth (plot: Pick<uPlot, 'width'>): number {
  return plot.width >= LABELS_MIN_PLOT_WIDTH ? LABELS_WIDTH : 0
}

// Both the scale and its ticks are computed from the whole visible history, even when zoomed
function scaleVisibleSeries (plot: HistoryPlot): ScaledRange {
  const visibleData = [...plot.data].filter((_, seriesIndex) => seriesIndex > 0 && plot.series[seriesIndex]?.show)

  return RelativeScale.scaleMatrix(visibleData, HISTORY_TICK_COUNT, HISTORY_MAX_FACTOR)
}

function scaleServer (plot: ServerPlot): ScaledRange {
  return RelativeScale.scale(plot.data[1] ?? [], SERVER_TICK_COUNT)
}

export function createHistoryGraphOptions ({ size, series, plugins }: HistoryGraphOptions) {
  return {
    ...size,
    plugins,
    // Without labels there has to be space for the last time on the axis
    padding: [12, (plot: Pick<uPlot, 'width'>) => getLabelsWidth(plot) || 20, 0, 0],
    cursor: {
      y: false
    },
    series: [
      {},
      ...series.map(({ color, isVisible }) => ({
        stroke: color,
        width: 2,
        show: isVisible,
        spanGaps: true,
        points: {
          show: false
        }
      }))
    ],
    axes: [
      {
        font: FONT,
        stroke: AXIS_COLOR,
        grid: {
          show: false
        },
        ticks: {
          show: false
        },
        space: 60
      },
      {
        font: FONT,
        stroke: AXIS_COLOR,
        size: 60,
        grid: {
          stroke: GRID_COLOR,
          width: 1
        },
        ticks: {
          show: false
        },
        splits: (plot: HistoryPlot) => {
          const { scaledMax, scale } = scaleVisibleSeries(plot)
          return RelativeScale.generateTicks(0, scaledMax, scale)
        }
      }
    ],
    scales: {
      x: {
        // uPlot shows several years if there is only a single point, which is the case right after the first start
        range: (plot: ServerPlot, min: number, max: number): uPlot.Range.MinMax => {
          const timestamps = plot.data[0]
          const first = timestamps?.[0]

          return first !== undefined && timestamps?.length === 1 ? [first - SINGLE_POINT_RANGE_SECONDS, first] : [min, max]
        }
      },
      y: {
        range: (plot: HistoryPlot) => {
          const { scaledMin, scaledMax } = scaleVisibleSeries(plot)
          return [scaledMin, scaledMax]
        }
      }
    },
    legend: {
      show: false
    }
  } satisfies uPlot.Options
}

export function createServerGraphOptions ({ width, color, plugins }: ServerGraphOptions) {
  return {
    ...getServerPlotSize(width),
    plugins,
    // Keeps the line and the hovered point from being cut off
    padding: [6, 6, 6, 6],
    cursor: {
      y: false,
      drag: {
        setScale: false,
        x: false,
        y: false
      },
      sync: {
        key: 'minetrack-server',
        setSeries: true
      }
    },
    series: [
      {},
      {
        stroke: color,
        width: 2,
        spanGaps: true,
        points: {
          show: false
        }
      }
    ],
    axes: [
      {
        show: false
      },
      {
        show: false
      }
    ],
    scales: {
      y: {
        range: (plot: ServerPlot) => {
          const { scaledMin, scaledMax } = scaleServer(plot)
          return [scaledMin, scaledMax]
        }
      }
    },
    legend: {
      show: false
    }
  } satisfies uPlot.Options
}
