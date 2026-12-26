import assert from 'node:assert/strict'
import { describe, test } from 'node:test'
import type { TestContext } from 'node:test'
import type uPlot from 'uplot'

import { RelativeScale } from '../../assets/src/scale.ts'
import { alignGraphData, alignToTimestamps, isZoomed } from '../../assets/src/graph/align.ts'
import { createHistoryGraphOptions, createServerGraphOptions, getHistoryPlotSize, getLabelsWidth } from '../../assets/src/graph/options.ts'
import { fitText, getLatestValue, layoutLabels } from '../../assets/src/graph/seriesLabels.ts'
import { getClosestSeriesIndex, getTooltipRows, tooltipPlugin } from '../../assets/src/graph/tooltipPlugin.ts'
import type { HoverablePlot, SeriesPlot, TooltipPosition } from '../../assets/src/graph/tooltipPlugin.ts'
import type { PlayerCount } from '../../shared/protocol.ts'

describe('RelativeScale', () => {
  test('rounds the bounds to the smallest scale within the tick count', () => {
    assert.deepEqual(RelativeScale.scale([12, 38], 4), { scaledMin: 10, scaledMax: 40, scale: 10 })
    assert.deepEqual(RelativeScale.scale([12, 380], 4), { scaledMin: 0, scaledMax: 400, scale: 100 })
  })

  test('never returns an empty range', () => {
    assert.deepEqual(RelativeScale.scale([20, 20], 4), { scaledMin: 20, scaledMax: 30, scale: 10 })
  })

  test('ignores failed pings', () => {
    assert.deepEqual(RelativeScale.scale([null, 12, null, 38], 4), RelativeScale.scale([12, 38], 4))
  })

  test('handles empty data', () => {
    const expected = { scaledMin: 0, scaledMax: 10, scale: 10 }

    assert.deepEqual(RelativeScale.scale([], 4), expected)
    assert.deepEqual(RelativeScale.scale([null, null], 4), expected)
    assert.deepEqual(RelativeScale.scaleMatrix([], 10, 4), expected)
    assert.deepEqual(RelativeScale.scaleMatrix([[], [null]], 10, 4), expected)
  })

  test('scales a matrix from zero to its highest value', () => {
    assert.deepEqual(RelativeScale.scaleMatrix([[50, null], [420, 60]], 10, 4), { scaledMin: 0, scaledMax: 500, scale: 100 })
  })

  test('stops increasing the scale at the maximum factor', () => {
    assert.deepEqual(RelativeScale.scaleMatrix([[205000]], 10, 4), { scaledMin: 0, scaledMax: 210000, scale: 10000 })
  })

  test('supports more values than the call stack', () => {
    assert.equal(RelativeScale.scaleMatrix([Array(300000).fill(7)], 10, 4).scaledMax, 10)
  })

  test('generates ticks including both ends', () => {
    assert.deepEqual(RelativeScale.generateTicks(0, 30, 10), [0, 10, 20, 30])
  })
})

describe('alignment', () => {
  test('pads the start of shorter data without changing it', () => {
    const playerCounts = [1, 2]

    assert.deepEqual(alignToTimestamps([10, 20, 30, 40], playerCounts), [null, null, 1, 2])
    assert.deepEqual(playerCounts, [1, 2])
  })

  test('returns data of the right length as is', () => {
    const playerCounts = [1, 2]

    assert.equal(alignToTimestamps([10, 20], playerCounts), playerCounts)
  })

  test('builds an array for each server, even without any data', () => {
    assert.deepEqual(alignGraphData([10, 20], [[1, 2], [3]], 3), [[10, 20], [1, 2], [null, 3], [null, null]])
    assert.deepEqual(alignGraphData([], [[], []], 2), [[], [], []])
  })
})

describe('isZoomed', () => {
  function plotOf (timestamps: number[], min?: number, max?: number): Parameters<typeof isZoomed>[0] {
    return { data: [timestamps], scales: { x: { min, max } } }
  }

  test('compares the scale to the displayed data', () => {
    assert.equal(isZoomed(plotOf([10, 20, 30], 10, 30)), false)
    assert.equal(isZoomed(plotOf([10, 20, 30], 15, 30)), true)
    assert.equal(isZoomed(plotOf([10, 20, 30], 10, 25)), true)
  })

  test('is false without data', () => {
    assert.equal(isZoomed(plotOf([])), false)
  })

  test('is false for the extended scale of a single point', () => {
    assert.equal(isZoomed(plotOf([10], 10, 86410)), false)
  })
})

describe('options', () => {
  test('only reserves space for the labels if the graph is large enough', () => {
    assert.equal(getLabelsWidth({ width: 1000 }), 144)
    assert.equal(getLabelsWidth({ width: 360 }), 0)
  })

  test('scales the history graph to the visible series only', () => {
    const options = createHistoryGraphOptions({
      size: getHistoryPlotSize(1000),
      series: [{ color: '#111', isVisible: true }, { color: '#222', isVisible: false }],
      plugins: []
    })
    const plot: Parameters<typeof options.scales.y.range>[0] = {
      data: [[1, 2], [5, 42], [900, 950]],
      series: options.series
    }

    const series: uPlot.Series[] = options.series

    assert.deepEqual(series.map(({ stroke, show }) => [stroke, show]), [[undefined, undefined], ['#111', true], ['#222', false]])
    assert.deepEqual(options.scales.y.range(plot), [0, 50])
    assert.deepEqual(options.axes[1]?.splits?.(plot), [0, 10, 20, 30, 40, 50])
  })

  test('shows an hour if there is only a single point', () => {
    const { range } = createHistoryGraphOptions({ size: getHistoryPlotSize(1000), series: [], plugins: [] }).scales.x

    assert.deepEqual(range({ data: [[7200], [5]] }, 7200, 90000), [3600, 7200])
    assert.deepEqual(range({ data: [[7200, 7260], [5, 6]] }, 7200, 7260), [7200, 7260])
  })

  test('scales the server graph to its own bounds', () => {
    const options = createServerGraphOptions({ width: 200, color: '#111', plugins: [] })

    assert.deepEqual(options.scales.y.range({ data: [[1, 2], [12, 38]] }), [10, 40])
    assert.deepEqual(options.scales.y.range({ data: [[], []] }), [0, 10])
  })
})

describe('series labels', () => {
  const createLabels = (...positions: number[]) => positions.map(y => ({ text: `y${y}`, color: '#111', y }))
  const layout = (...positions: number[]) => layoutLabels(createLabels(...positions), 18, 200).map(({ text, y }) => [text, y])

  test('keeps labels which do not overlap next to their line', () => {
    assert.deepEqual(layout(100, 20), [['y20', 20], ['y100', 100]])
  })

  test('moves overlapping labels down', () => {
    assert.deepEqual(layout(100, 105), [['y100', 100], ['y105', 118]])
  })

  test('drops labels which would be too far from their line or below the graph', () => {
    assert.deepEqual(layout(100, 101, 102), [['y100', 100], ['y101', 118]])
    assert.deepEqual(layout(190, 195), [['y190', 190]])
  })

  test('ignores a few failed pings, but not servers which are offline', () => {
    assert.equal(getLatestValue([5, 6, 7], 2), 7)
    assert.equal(getLatestValue([5, 6, null, null], 3), 6)
    assert.equal(getLatestValue([5, null, null, null, null, null], 5), null)
    assert.equal(getLatestValue([], -1), null)
  })

  test('shortens long names', () => {
    const measure = (text: string) => text.length

    assert.equal(fitText('Hypixel', 10, measure), 'Hypixel')
    assert.equal(fitText('A very long name', 10, measure), 'A very ...')
  })
})

// A plot with a height of 100 CSS pixels showing values 0 to 100, a value of 70 is drawn at 30px
function createPlot (cursorTop: number, values: PlayerCount[], hidden: number[] = []): SeriesPlot {
  return {
    bbox: { height: 200 },
    cursor: { top: cursorTop },
    scales: { y: { min: 0, max: 100 } },
    series: [{}, ...values.map((_, i) => ({ scale: 'y', show: !hidden.includes(i) }))],
    data: [[1000], ...values.map(value => [value])]
  }
}

describe('getClosestSeriesIndex', () => {
  test('finds the series closest to the cursor', () => {
    assert.equal(getClosestSeriesIndex(createPlot(30, [10, 65, 90]), 0, 2), 2)
    assert.equal(getClosestSeriesIndex(createPlot(95, [10, 65, 90]), 0, 2), 1)
  })

  test('skips hidden series and missing points', () => {
    assert.equal(getClosestSeriesIndex(createPlot(30, [10, 70, 90], [1]), 0, 2), 3)
    assert.equal(getClosestSeriesIndex(createPlot(30, [10, null, 90]), 0, 2), 3)
  })

  test('returns -1 when there is nothing to choose from', () => {
    assert.equal(getClosestSeriesIndex(createPlot(30, [null, 70], [1]), 0, 2), -1)
    assert.equal(getClosestSeriesIndex(createPlot(30, []), 0, 2), -1)
  })
})

describe('getTooltipRows', () => {
  const servers = ['Delta', 'alpha', 'Charlie', 'Bravo'].map((name, serverId) => ({ serverId, name }))

  test('sorts favorites first, then by name, and marks the closest series', () => {
    const rows = getTooltipRows({
      plot: createPlot(30, [70, 20, 50, null], [2]),
      idx: 0,
      pixelRatio: 2,
      servers,
      visibleIds: [0, 1, 3],
      favoriteIds: [0, 2]
    })

    assert.deepEqual(rows, [
      { serverId: 0, name: 'Delta', isFavorite: true, isClosest: true, playerCount: 70 },
      { serverId: 1, name: 'alpha', isFavorite: false, isClosest: false, playerCount: 20 },
      { serverId: 3, name: 'Bravo', isFavorite: false, isClosest: false, playerCount: null }
    ])
  })
})

describe('tooltipPlugin', () => {
  class FakeOverlay extends EventTarget {
    getBoundingClientRect () {
      return { left: 100, top: 200 }
    }
  }

  function setup (t: TestContext) {
    const calls: Array<[TooltipPosition, number] | 'leave'> = []
    const over = new FakeOverlay()

    Object.defineProperty(globalThis, 'window', { value: { scrollX: 1, scrollY: 2 }, configurable: true })
    t.after(() => Reflect.deleteProperty(globalThis, 'window'))

    const { hooks } = tooltipPlugin<HoverablePlot>({
      onHover: (_, position, idx) => calls.push([position, idx]),
      onLeave: () => calls.push('leave')
    })
    const plot: HoverablePlot = { over, cursor: { left: 10, top: 20, idx: 5 } }
    hooks.init(plot)

    return { calls, over, hooks, plot }
  }

  test('reports the page position while hovered', (t) => {
    const { calls, over, hooks, plot } = setup(t)

    over.dispatchEvent(new Event('mouseenter'))
    hooks.setCursor(plot)
    over.dispatchEvent(new Event('mouseleave'))

    assert.deepEqual(calls, [[{ left: 111, top: 222 }, 5], 'leave'])
  })

  test('stops following the cursor once it has left', (t) => {
    const { calls, over, hooks, plot } = setup(t)

    over.dispatchEvent(new Event('mouseenter'))
    over.dispatchEvent(new Event('mouseleave'))
    hooks.setCursor(plot)

    assert.deepEqual(calls, ['leave'])
  })

  test('ignores cursors synced from other plots', (t) => {
    const { calls, hooks, plot } = setup(t)

    hooks.setCursor(plot)
    hooks.destroy(plot)

    assert.deepEqual(calls, [])
  })

  test('hands over the tooltip even if the previous plot never fired a mouseleave event', (t) => {
    const previous = setup(t)
    const next = setup(t)

    previous.over.dispatchEvent(new Event('mouseenter'))
    next.over.dispatchEvent(new Event('mouseenter'))
    previous.hooks.setCursor(previous.plot)
    next.hooks.setCursor(next.plot)
    next.hooks.destroy(next.plot)

    assert.deepEqual(previous.calls, [])
    assert.deepEqual(next.calls, [[{ left: 111, top: 222 }, 5], 'leave'])
  })

  test('hides the tooltip without a data point and when destroyed', (t) => {
    const { calls, over, hooks, plot } = setup(t)

    over.dispatchEvent(new Event('mouseenter'))
    plot.cursor.idx = null
    hooks.setCursor(plot)
    hooks.destroy(plot)

    assert.deepEqual(calls, ['leave', 'leave'])
  })
})
