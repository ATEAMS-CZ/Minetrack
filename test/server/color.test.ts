import assert from 'node:assert/strict'
import { test } from 'node:test'

import { generateColor } from '../../lib/color.ts'

test('generates valid and distinct colors', () => {
  const colors = Array.from({ length: 100 }, (_, serverId) => generateColor(serverId))

  for (const color of colors) {
    assert.match(color, /^#[0-9a-f]{6}$/)
  }

  assert.equal(new Set(colors).size, colors.length)
})

test('converts the hue as css does', () => {
  // hsl(41, 50%, 70%)
  assert.equal(generateColor(0), '#d9c18c')
})
