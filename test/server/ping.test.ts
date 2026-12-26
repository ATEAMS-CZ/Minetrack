import { logs } from './setup.ts'

import assert from 'node:assert/strict'
import { beforeEach, describe, test } from 'node:test'

import { capPlayerCount } from '../../lib/ping.ts'

describe('capPlayerCount', () => {
  beforeEach(() => {
    logs.length = 0
  })

  test('returns valid player counts as is', () => {
    assert.equal(capPlayerCount('localhost', 0), 0)
    assert.equal(capPlayerCount('localhost', 250000), 250000)
    assert.equal(logs.length, 0)
  })

  test('caps player counts which are too high', () => {
    assert.equal(capPlayerCount('localhost', 250001), 250000)
    assert.equal(logs.length, 1)
  })

  test('replaces negative and unparseable player counts with 0', () => {
    assert.equal(capPlayerCount('localhost', -1), 0)
    assert.equal(capPlayerCount('localhost', NaN), 0)
    assert.equal(logs.length, 2)
  })
})
