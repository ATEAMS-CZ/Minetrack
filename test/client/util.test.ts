import assert from 'node:assert/strict'
import { describe, test } from 'node:test'

import { formatDate, formatDateUtc, formatMinecraftServerAddress, formatMinecraftVersions, formatNumber, formatPercent, formatTimestampSeconds } from '../../assets/src/util.ts'

describe('formatMinecraftVersions', () => {
  const knownVersions = ['1.7', '1.8', '1.9', '1.10', '1.11', '1.12']

  test('joins consecutive versions into a range', () => {
    assert.equal(formatMinecraftVersions([1, 2, 3], knownVersions), '1.8-1.10')
    assert.equal(formatMinecraftVersions([0, 1, 2, 3, 4, 5], knownVersions), '1.7-1.12')
  })

  test('splits ranges at missing versions', () => {
    assert.equal(formatMinecraftVersions([0, 1, 3, 4, 5], knownVersions), '1.7-1.8, 1.10-1.12')
  })

  test('uses only the name for a single version', () => {
    assert.equal(formatMinecraftVersions([2], knownVersions), '1.9')
    assert.equal(formatMinecraftVersions([0, 2, 4, 5], knownVersions), '1.7, 1.9, 1.11-1.12')
  })

  test('returns nothing without supported or known versions', () => {
    assert.equal(formatMinecraftVersions([], knownVersions), undefined)
    assert.equal(formatMinecraftVersions(undefined, knownVersions), undefined)
    assert.equal(formatMinecraftVersions([0], []), undefined)
    assert.equal(formatMinecraftVersions([0], undefined), undefined)
  })
})

test('formatMinecraftServerAddress only shows ports other than the defaults', () => {
  assert.equal(formatMinecraftServerAddress('example.com'), 'example.com')
  assert.equal(formatMinecraftServerAddress('example.com', 25565), 'example.com')
  assert.equal(formatMinecraftServerAddress('example.com', 19132), 'example.com')
  assert.equal(formatMinecraftServerAddress('example.com', 25566), 'example.com:25566')
})

test('formatNumber separates thousands and replaces missing values', () => {
  assert.equal(formatNumber(0), '0')
  assert.equal(formatNumber(999), '999')
  assert.equal(formatNumber(1000), '1,000')
  assert.equal(formatNumber(1234567), '1,234,567')
  assert.equal(formatNumber(null), '-')
  assert.equal(formatNumber(undefined), '-')
})

test('formatPercent rounds to one decimal place', () => {
  assert.equal(formatPercent(1, 3), '33.3%')
  assert.equal(formatPercent(2, 3), '66.7%')
  assert.equal(formatPercent(5, 5), '100%')
})

test('dates and times are formatted from seconds', () => {
  const secs = Date.UTC(2024, 0, 2, 23, 59, 58) / 1000

  assert.equal(formatDateUtc(secs), '2024-01-02')
  assert.equal(formatDateUtc(NaN), '')
  assert.equal(formatDate(secs), new Date(secs * 1000).toLocaleDateString())
  assert.equal(formatTimestampSeconds(secs), new Date(secs * 1000).toLocaleTimeString())
})
