import type uPlot from 'uplot'

import type { PlayerCount } from '../../../shared/protocol.ts'

// The data format used by uPlot, playerCounts are ordered by serverId
export type GraphData = [timestamps: number[], ...playerCounts: PlayerCount[][]]

// Require each array of player counts to be as long as timestamps, if not, pad it at the start with null values
// This ensures newer servers with less history do not left align due to a lower length
export function alignToTimestamps (timestamps: number[], playerCounts: PlayerCount[] = []): PlayerCount[] {
  const lengthDiff = timestamps.length - playerCounts.length

  if (lengthDiff <= 0) {
    return playerCounts
  }

  return [...Array<null>(lengthDiff).fill(null), ...playerCounts]
}

// uPlot requires an array for each series, so every server gets one even if it is missing in graphData
export function alignGraphData (timestamps: number[], graphData: PlayerCount[][], serverCount: number): GraphData {
  return [
    timestamps,
    ...Array.from({ length: serverCount }, (_, serverId) => alignToTimestamps(timestamps, graphData[serverId]))
  ]
}

// Must be called before the plot receives new data, otherwise the timestamps
// do not match the current scale and the plot always looks zoomed
export function isZoomed (plot: Pick<uPlot, 'data' | 'scales'>): boolean {
  const timestamps = plot.data[0]
  const first = timestamps?.[0]
  const last = timestamps?.[timestamps.length - 1]

  const { min, max } = plot.scales.x ?? {}

  // The scale has no limits as long as there is no data
  if (first === undefined || last === undefined || typeof min !== 'number' || typeof max !== 'number') {
    return false
  }

  return min > first || max < last
}
