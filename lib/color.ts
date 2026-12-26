const START_HUE = 41
// The golden angle spreads the hues evenly, regardless of the number of servers
const HUE_STEP = 137.508
const SATURATION = 0.5
const LIGHTNESS = 0.7

// Returns a color which is easy to tell apart from those of the neighboring servers
// All colors share the same lightness to be readable on the dark background of the page
export function generateColor (serverId: number): string {
  const hue = (START_HUE + serverId * HUE_STEP) % 360

  // See https://www.w3.org/TR/css-color-4/#hsl-to-rgb
  const toHex = (n: number) => {
    const k = (n + hue / 30) % 12
    const value = LIGHTNESS - SATURATION * Math.min(LIGHTNESS, 1 - LIGHTNESS) * Math.max(-1, Math.min(k - 3, 9 - k, 1))

    return Math.round(value * 255).toString(16).padStart(2, '0')
  }

  return `#${toHex(0)}${toHex(8)}${toHex(4)}`
}
