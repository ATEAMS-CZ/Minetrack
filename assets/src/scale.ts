// Player counts as handled by uPlot, failed pings are null
type PlotValues = Iterable<number | null | undefined>

export interface ScaledRange {
  scaledMin: number
  scaledMax: number
  scale: number
}

interface Bounds {
  min: number
  max: number
}

export class RelativeScale {
  static scale (data: PlotValues, tickCount: number, maxFactor?: number): ScaledRange {
    const { min, max } = RelativeScale.calculateBounds(data)

    let factor = 1

    while (true) {
      const scale = Math.pow(10, factor)

      const scaledMin = min - (min % scale)
      let scaledMax = max + (max % scale === 0 ? 0 : scale - (max % scale))

      // Prevent min/max from being equal (and generating 0 ticks)
      // This happens when all data points are products of scale value
      if (scaledMin === scaledMax) {
        scaledMax += scale
      }

      const ticks = (scaledMax - scaledMin) / scale

      if (ticks <= tickCount || factor === maxFactor) {
        return {
          scaledMin,
          scaledMax,
          scale
        }
      } else {
        // Too many steps between min/max, increase factor and try again
        factor++
      }
    }
  }

  static scaleMatrix (data: Iterable<PlotValues>, tickCount: number, maxFactor?: number): ScaledRange {
    let max = 0

    for (const values of data) {
      max = Math.max(max, RelativeScale.calculateBounds(values).max)
    }

    return RelativeScale.scale([0, max], tickCount, maxFactor)
  }

  static generateTicks (min: number, max: number, step: number): number[] {
    const ticks: number[] = []
    for (let i = min; i <= max; i += step) {
      ticks.push(i)
    }
    return ticks
  }

  // Both values are 0 if there is no data
  static calculateBounds (data: PlotValues): Bounds {
    let min = Number.POSITIVE_INFINITY
    let max = Number.NEGATIVE_INFINITY

    // Do not spread the data into Math.min/max, large arrays reach the max call stack size
    // https://stackoverflow.com/questions/63705432/maximum-call-stack-size-exceeded-when-using-the-dots-operator/63706516#63706516
    for (const value of data) {
      if (typeof value === 'number') {
        min = Math.min(min, value)
        max = Math.max(max, value)
      }
    }

    return {
      min: RelativeScale.isFiniteOrZero(min),
      max: RelativeScale.isFiniteOrZero(max)
    }
  }

  static isFiniteOrZero (value: number): number {
    return Number.isFinite(value) ? value : 0
  }
}
