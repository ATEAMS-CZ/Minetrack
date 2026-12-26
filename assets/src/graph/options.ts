import type uPlot from 'uplot'

import { RelativeScale } from '../scale.ts'
import type { ScaledRange } from '../scale.ts'

const FONT = '14px "Open Sans", sans-serif'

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
  plugins: uPlot.Plugin[]
}

// The parts of uPlot required to compute the scale of a graph
type ServerPlot = Pick<uPlot, 'data'>

interface HistoryPlot extends ServerPlot {
  series: Pick<uPlot.Series, 'show'>[]
}

export function getHistoryPlotSize (windowWidth: number): PlotSize {
  return {
    width: Math.max(windowWidth, 800) * 0.9,
    height: 400
  }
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
        stroke: '#FFF',
        grid: {
          show: false
        },
        space: 60
      },
      {
        font: FONT,
        stroke: '#FFF',
        size: 65,
        grid: {
          stroke: '#333',
          width: 1
        },
        splits: (plot: HistoryPlot) => {
          const { scaledMax, scale } = scaleVisibleSeries(plot)
          return RelativeScale.generateTicks(0, scaledMax, scale)
        }
      }
    ],
    scales: {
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

export function createServerGraphOptions ({ plugins }: ServerGraphOptions) {
  return {
    height: 100,
    width: 400,
    plugins,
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
        stroke: '#E9E581',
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
        ticks: {
          show: false
        },
        font: FONT,
        stroke: '#A3A3A3',
        size: 55,
        grid: {
          stroke: '#333',
          width: 1
        },
        splits: (plot: ServerPlot) => {
          const { scaledMin, scaledMax, scale } = scaleServer(plot)
          return RelativeScale.generateTicks(scaledMin, scaledMax, scale)
        }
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
