import './setup.ts'

import assert from 'node:assert/strict'
import { beforeEach, describe, test } from 'node:test'

import { App } from '../../lib/app.ts'
import { config } from '../../lib/config.ts'
import { ServerRegistration } from '../../lib/servers.ts'
import { GRAPH_UPDATE_TIME_GAP, TimeTracker } from '../../lib/time.ts'

const START_SECONDS = 1_700_000_000

describe('time tracker', () => {
  beforeEach(() => {
    config.logToDatabase = true
  })

  test('only adds points once their results are stored', t => {
    t.mock.timers.enable({ apis: ['Date'], now: START_SECONDS * 1000 })

    const timeTracker = new TimeTracker()
    const point = timeTracker.newPointTimestamp()

    assert.deepEqual(point, { timestamp: START_SECONDS * 1000, updateHistoryGraph: true })
    assert.deepEqual(timeTracker.getServerGraphPoints(), [])
    assert.deepEqual(timeTracker.getGraphPoints(), [])

    // The history graph is still due while no point has been added
    assert.equal(timeTracker.newPointTimestamp().updateHistoryGraph, true)

    timeTracker.addPointTimestamp(point)

    assert.deepEqual(timeTracker.getServerGraphPoints(), [START_SECONDS])
    assert.deepEqual(timeTracker.getGraphPoints(), [START_SECONDS])
  })

  test('adds a history graph point once per time gap', t => {
    t.mock.timers.enable({ apis: ['Date'], now: START_SECONDS * 1000 })

    const timeTracker = new TimeTracker()

    for (const elapsed of [0, GRAPH_UPDATE_TIME_GAP - 1000, 1000]) {
      t.mock.timers.tick(elapsed)
      timeTracker.addPointTimestamp(timeTracker.newPointTimestamp())
    }

    assert.deepEqual(timeTracker.getServerGraphPoints(), [START_SECONDS, START_SECONDS + 59, START_SECONDS + 60])
    assert.deepEqual(timeTracker.getGraphPoints(), [START_SECONDS, START_SECONDS + 60])
  })

  test('never adds history graph points without a database', () => {
    config.logToDatabase = false

    const timeTracker = new TimeTracker()

    timeTracker.addPointTimestamp(timeTracker.newPointTimestamp())

    assert.equal(timeTracker.getServerGraphPoints().length, 1)
    assert.deepEqual(timeTracker.getGraphPoints(), [])
  })

  test('sends as many timestamps as player counts while pinging', t => {
    const app = new App(undefined)
    const server = new ServerRegistration(app, 0, { name: 'Example', ip: 'localhost', type: 'PE', color: '#ffffff' })
    app.serverRegistrations.push(server)

    const startPingTasks = t.mock.method(app.pingController, 'startPingTasks', () => {})

    for (let completed = 0; completed < 2; completed++) {
      app.pingController.pingAll()

      for (const expected of [completed, completed + 1]) {
        const { timestampPoints, servers } = app.getInitMessage()

        assert.equal(timestampPoints.length, expected)
        assert.equal(servers[0]?.playerCountHistory?.length ?? 0, expected)

        if (expected === completed) {
          const onResults = startPingTasks.mock.calls[completed]?.arguments[0]
          assert.ok(onResults)

          onResults([{ resp: { players: { online: 10 } }, version: server.getNextProtocolVersion() }])
        }
      }
    }
  })
})
