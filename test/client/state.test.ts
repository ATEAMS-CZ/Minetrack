import assert from 'node:assert/strict'
import { afterEach, beforeEach, describe, mock, test } from 'node:test'

import { openConnection } from '../../assets/src/hooks/useMinetrack.ts'
import { DEFAULT_PREFERENCES, loadPreferences, savePreferences } from '../../assets/src/state/preferences.ts'
import { createInitialState, reducer } from '../../assets/src/state/reducer.ts'
import { getOrderedServers, getSortOption, getTotalPlayerCount, isServerVisible } from '../../assets/src/state/selectors.ts'

import type { InitPayload, PlayerCount, PublicConfig, ServerMessage, ServerPingHistory, ServerUpdate } from '../../shared/protocol.ts'
import type { Action, Preferences, ReadyState, Server, State } from '../../assets/src/state/types.ts'

const SERVER_NAMES = ['Alpha', 'Beta', 'Gamma']

function createPayload (servers: ServerPingHistory[], config: Partial<PublicConfig> = {}): InitPayload {
  return {
    config: {
      graphDurationLabel: '24h',
      graphMaxLength: 4,
      serverGraphMaxLength: 3,
      servers: SERVER_NAMES.slice(0, servers.length).map(name => ({ name, ip: `${name}.example.com`, type: 'PC', color: '#FFFFFF' })),
      minecraftVersions: { PC: ['1.8', '1.9'] },
      isGraphVisible: true,
      ...config
    },
    timestampPoints: [100],
    servers
  }
}

function createPings (...playerCounts: PlayerCount[]): ServerPingHistory[] {
  return playerCounts.map(playerCount => ({ playerCount, playerCountHistory: [playerCount] }))
}

function assertReady (state: State): asserts state is ReadyState {
  assert.equal(state.isReady, true)
}

function reduce (state: State, ...actions: Action[]): ReadyState {
  const nextState = actions.reduce(reducer, state)
  assertReady(nextState)
  return nextState
}

function createReadyState (...playerCounts: PlayerCount[]): ReadyState {
  return reduce(createInitialState(createPayload(createPings(...playerCounts))))
}

function getServer (state: State, serverId: number): Server {
  const server = state.servers[serverId]
  assert.ok(server)
  return server
}

function updateServers (timestamp: number, updates: ServerUpdate[], updateHistoryGraph = false): Action {
  return { type: 'updateServers', payload: { timestamp, updateHistoryGraph, updates } }
}

function getVisibleNames (state: State): string[] {
  return state.servers.filter(server => isServerVisible(state, server)).map(server => server.name)
}

const withPreferences = (preferences: Partial<Preferences>): Action => ({
  type: 'loadPreferences',
  preferences: { ...DEFAULT_PREFERENCES, ...preferences }
})

describe('initial state', () => {
  test('waits for the connection without a payload', () => {
    const state = createInitialState(null)

    assert.equal(state.isReady, false)
    assert.equal(state.caption, 'Connecting...')
    assert.deepEqual(state.servers, [])
  })

  test('is ready with a payload', () => {
    const state = createReadyState(10, 30, 20)

    assert.equal(state.caption, null)
    assert.deepEqual(state.order, [1, 2, 0])
    assert.deepEqual(state.ranks, { 0: 2, 1: 0, 2: 1 })
    assert.equal(getTotalPlayerCount(state), 60)
  })

  test('does not share its arrays with the payload', () => {
    const payload = createPayload(createPings(10))
    const { graph } = getServer(createInitialState(payload), 0)

    payload.timestampPoints.push(200)
    payload.servers[0]?.playerCountHistory?.push(20)

    assert.deepEqual(graph, { timestamps: [100], playerCounts: [10] })
  })

  test('handles servers which have not been pinged yet', () => {
    const state = createInitialState(createPayload([{ error: { message: 'Pinging...' } }]))
    const server = getServer(state, 0)

    assert.equal(server.error, 'Pinging...')
    assert.equal(server.playerCount, 0)
    assert.equal(server.displayedPlayerCount, null)
    assert.deepEqual(server.graph, { timestamps: [], playerCounts: [] })
  })

  test('uses a generic error for a failed last ping', () => {
    const server = getServer(createReadyState(null), 0)

    assert.equal(server.error, 'Failed to ping')
    assert.equal(server.displayedPlayerCount, null)
    assert.equal(server.playerCount, 0)
  })
})

describe('connection', () => {
  test('flushes everything but the preferences when disconnected', () => {
    const ready = reduce(createReadyState(10, 20), withPreferences({ favorites: ['Alpha'] }))
    const state = reducer(ready, { type: 'disconnected', caption: 'Lost connection!' })

    assert.equal(state.isReady, false)
    assert.equal(state.caption, 'Lost connection!')
    assert.equal(state.config, null)
    assert.deepEqual(state.servers, [])
    assert.deepEqual(state.order, [])
    assert.deepEqual(state.preferences.favorites, ['Alpha'])

    const reconnected = reduce(state, { type: 'init', payload: createPayload(createPings(10, 20)) })
    assert.deepEqual(reconnected.order, [0, 1])
  })

  test('only changes the caption while disconnected', () => {
    const ready = createReadyState(10)
    assert.equal(reducer(ready, { type: 'caption', caption: 'Loading...' }), ready)

    const disconnected = createInitialState(null)
    assert.equal(reducer(disconnected, { type: 'caption', caption: 'Loading...' }).caption, 'Loading...')
  })

  test('ignores actions which need the servers while disconnected', () => {
    const state = createInitialState(null)
    const actions: Action[] = [
      updateServers(200, [{ playerCount: 1 }]),
      { type: 'historyGraph', payload: { timestamps: [], graphData: [] } },
      { type: 'sort' },
      { type: 'cycleSort' },
      { type: 'toggleFavorite', serverId: 0 },
      { type: 'setServerVisible', serverId: 0, visible: false },
      { type: 'showServers', show: 'none' }
    ]

    for (const action of actions) {
      assert.equal(reducer(state, action), state, action.type)
    }
  })
})

describe('server updates', () => {
  test('retains the last player count for up to 5 failed pings', () => {
    let state = createReadyState(10)

    for (let i = 1; i <= 5; i++) {
      state = reduce(state, updateServers(100 + i, [{ playerCount: null, error: { message: 'Timeout' } }]))

      assert.equal(getServer(state, 0).playerCount, 10)
      assert.equal(getServer(state, 0).displayedPlayerCount, null)
      assert.equal(getServer(state, 0).error, 'Timeout')
    }

    state = reduce(state, updateServers(106, [{ playerCount: null }]))
    assert.equal(getServer(state, 0).playerCount, 0)
    assert.equal(getServer(state, 0).error, 'Failed to ping')
  })

  test('counts only failed pings in a row', () => {
    const failures = Array.from({ length: 5 }, (_, i) => updateServers(101 + i, [{ playerCount: null }]))
    const state = reduce(createReadyState(10), ...failures, updateServers(110, [{ playerCount: 20 }]), ...failures)

    assert.equal(getServer(state, 0).playerCount, 20)
    assert.equal(getServer(state, 0).failedPings, 5)
  })

  test('a successful ping clears the error, even without any players', () => {
    const state = reduce(createReadyState(null), updateServers(200, [{ playerCount: 0 }]))

    assert.equal(getServer(state, 0).error, null)
    assert.equal(getServer(state, 0).displayedPlayerCount, 0)
  })

  test('trims the server graph to serverGraphMaxLength', () => {
    const state = reduce(
      createReadyState(1),
      updateServers(200, [{ playerCount: 2 }]),
      updateServers(300, [{ playerCount: null }]),
      updateServers(400, [{ playerCount: 4 }])
    )

    assert.deepEqual(getServer(state, 0).graph, { timestamps: [200, 300, 400], playerCounts: [2, null, 4] })
  })

  test('keeps optional values until they change', () => {
    const recordData = { playerCount: 50, timestamp: 1 }
    const peakData = { playerCount: 40, timestamp: 2 }

    const updated = reduce(createReadyState(10), updateServers(200, [{ playerCount: 10, recordData, graphPeakData: peakData, versions: [0], favicon: '/favicon' }]))
    const server = getServer(reduce(updated, updateServers(300, [{ playerCount: 11 }])), 0)

    assert.equal(server.recordData, recordData)
    assert.equal(server.peakData, peakData)
    assert.deepEqual(server.versions, [0])
    assert.equal(server.favicon, '/favicon')
  })

  test('does not reorder the servers until they are sorted', () => {
    const updated = reduce(createReadyState(10, 5), updateServers(200, [{ playerCount: 1 }, { playerCount: 5 }]))
    assert.deepEqual(updated.order, [0, 1])

    const sorted = reduce(updated, { type: 'sort' })
    assert.deepEqual(sorted.order, [1, 0])
    assert.equal(reducer(sorted, { type: 'sort' }), sorted)
  })
})

describe('history graph', () => {
  test('ignores new points until it is loaded', () => {
    assert.equal(reduce(createReadyState(1), updateServers(200, [{ playerCount: 2 }], true)).history, null)
  })

  test('appends new points only if requested and trims them to graphMaxLength', () => {
    const loaded = reduce(createReadyState(1, 2), {
      type: 'historyGraph',
      payload: { timestamps: [1, 2, 3], graphData: [[1, 2, 3], [4, 5, 6]] }
    })

    assert.equal(reduce(loaded, updateServers(4, [{ playerCount: 9 }, { playerCount: 9 }])).history, loaded.history)

    const { history } = reduce(
      loaded,
      updateServers(4, [{ playerCount: 4 }, { playerCount: null }], true),
      updateServers(5, [{ playerCount: 5 }, { playerCount: 8 }], true)
    )

    assert.deepEqual(history, { timestamps: [2, 3, 4, 5], graphData: [[2, 3, 4, 5], [5, 6, null, 8]] })
  })
})

describe('sorting', () => {
  const record = (playerCount: number) => ({ playerCount, timestamp: 1 })

  test('shows favorites first without changing the ranks', () => {
    const state = reduce(createReadyState(10, 30, 20), { type: 'toggleFavorite', serverId: 0 })

    assert.deepEqual(state.preferences.favorites, ['Alpha'])
    assert.deepEqual(getOrderedServers(state).map(server => server.name), ['Alpha', 'Beta', 'Gamma'])
    assert.deepEqual(state.ranks, { 0: 2, 1: 0, 2: 1 })

    const reverted = reduce(state, { type: 'toggleFavorite', serverId: 0 })
    assert.deepEqual(reverted.preferences.favorites, [])
    assert.deepEqual(reverted.order, [1, 2, 0])
  })

  test('skips the options without any data', () => {
    const state = createReadyState(10, 20)
    assert.equal(reducer(state, { type: 'cycleSort' }), state)

    const withRecord = reduce(state, updateServers(200, [{ playerCount: 10, recordData: record(50) }, { playerCount: 20 }]))
    const byRecord = reduce(withRecord, { type: 'cycleSort' })

    assert.deepEqual(getSortOption(byRecord), { name: 'Record', highlightedValue: 'record' })
    assert.equal(byRecord.preferences.sortOptionIndex, 2)
    assert.equal(getSortOption(reduce(byRecord, { type: 'cycleSort' })).name, 'Players')
  })

  test('cycles through all options and sorts servers without data last', () => {
    const payload = createPayload([
      { playerCount: 1, playerCountHistory: [1], graphPeakData: record(5), recordData: record(70) },
      { playerCount: 2, playerCountHistory: [2], graphPeakData: record(9), recordData: record(60) },
      { playerCount: 3, playerCountHistory: [3] }
    ])

    const byPlayers = reduce(createInitialState(payload))
    const byPeak = reduce(byPlayers, { type: 'cycleSort' })
    const byRecord = reduce(byPeak, { type: 'cycleSort' })

    assert.deepEqual([getSortOption(byPlayers).name, byPlayers.order], ['Players', [2, 1, 0]])
    assert.deepEqual([getSortOption(byPeak).name, byPeak.order], ['24h Peak', [1, 0, 2]])
    assert.deepEqual([getSortOption(byRecord).name, byRecord.order], ['Record', [0, 1, 2]])
    assert.deepEqual(reduce(byRecord, { type: 'cycleSort' }).order, byPlayers.order)
  })
})

describe('visibility', () => {
  test('hides and shows single servers', () => {
    const state = createReadyState(1, 2, 3)
    const hidden = reduce(state, { type: 'setServerVisible', serverId: 1, visible: false })

    assert.deepEqual(getVisibleNames(hidden), ['Alpha', 'Gamma'])
    assert.deepEqual(getVisibleNames(reduce(hidden, { type: 'setServerVisible', serverId: 1, visible: true })), SERVER_NAMES)

    assert.equal(reducer(state, { type: 'setServerVisible', serverId: 1, visible: true }), state)
    assert.equal(reducer(state, { type: 'setServerVisible', serverId: 9, visible: false }), state)
  })

  test('follows the favorites until changed manually', () => {
    const favorites = reduce(createReadyState(1, 2, 3), { type: 'toggleFavorite', serverId: 0 }, { type: 'showServers', show: 'favorites' })
    assert.deepEqual(getVisibleNames(favorites), ['Alpha'])

    const more = reduce(favorites, { type: 'toggleFavorite', serverId: 2 })
    assert.deepEqual(getVisibleNames(more), ['Alpha', 'Gamma'])

    const manual = reduce(more, { type: 'setServerVisible', serverId: 1, visible: true })
    assert.equal(manual.preferences.showOnlyFavorites, false)
    assert.deepEqual(getVisibleNames(reduce(manual, { type: 'toggleFavorite', serverId: 0 })), SERVER_NAMES)
  })

  test('shows and hides all servers', () => {
    const none = reduce(createReadyState(1, 2, 3), { type: 'showServers', show: 'none' })

    assert.deepEqual(getVisibleNames(none), [])
    assert.deepEqual(getVisibleNames(reduce(none, { type: 'showServers', show: 'all' })), SERVER_NAMES)
  })
})

describe('preferences', () => {
  let items: Map<string, string>

  const defineStorage = (descriptor: PropertyDescriptor) => {
    Object.defineProperty(globalThis, 'localStorage', { configurable: true, ...descriptor })
  }

  beforeEach(() => {
    items = new Map()

    defineStorage({
      value: {
        getItem: (key: string) => items.get(key) ?? null,
        setItem: (key: string, value: string) => items.set(key, value),
        removeItem: (key: string) => items.delete(key)
      }
    })
  })

  afterEach(() => {
    Reflect.deleteProperty(globalThis, 'localStorage')
  })

  test('are the defaults when nothing is stored', () => {
    assert.deepEqual(loadPreferences(), DEFAULT_PREFERENCES)

    const state = reducer(createInitialState(null), withPreferences({}))
    assert.equal(state.preferences, DEFAULT_PREFERENCES)
  })

  test('are the same after saving and loading them', () => {
    const preferences: Preferences = { favorites: ['Alpha'], hidden: ['Beta'], showOnlyFavorites: false, sortOptionIndex: 2 }

    savePreferences(DEFAULT_PREFERENCES, preferences)
    assert.deepEqual(loadPreferences(), preferences)

    savePreferences(preferences, DEFAULT_PREFERENCES)
    assert.equal(items.size, 0)
  })

  test('use the format of previous Minetrack versions', () => {
    savePreferences(DEFAULT_PREFERENCES, { favorites: ['Alpha'], hidden: ['Beta'], showOnlyFavorites: true, sortOptionIndex: 1 })

    // Hidden servers are not stored in "Only Favorites" mode
    assert.deepEqual(Object.fromEntries(items), {
      minetrack_favorite_servers: '["Alpha"]',
      minetrack_show_favorites: 'true',
      minetrack_sort_option_index: '1'
    })
  })

  test('are only saved when changed', () => {
    const stored = {
      minetrack_favorite_servers: '["Alpha"]',
      minetrack_hidden_servers: '["Beta"]',
      minetrack_sort_option_index: '2'
    }
    items = new Map(Object.entries(stored))

    // Another tab may still have older preferences than the stored ones
    savePreferences(DEFAULT_PREFERENCES, { ...DEFAULT_PREFERENCES })
    assert.deepEqual(Object.fromEntries(items), stored)

    savePreferences(DEFAULT_PREFERENCES, { ...DEFAULT_PREFERENCES, sortOptionIndex: 1 })
    assert.deepEqual(Object.fromEntries(items), { ...stored, minetrack_sort_option_index: '1' })

    savePreferences(DEFAULT_PREFERENCES, { ...DEFAULT_PREFERENCES, favorites: ['Gamma'] })
    assert.deepEqual(Object.fromEntries(items), { ...stored, minetrack_favorite_servers: '["Gamma"]', minetrack_sort_option_index: '1' })
  })

  test('replace the "Only Favorites" mode of another tab when hiding servers', () => {
    items.set('minetrack_show_favorites', 'true')

    savePreferences(DEFAULT_PREFERENCES, { ...DEFAULT_PREFERENCES, hidden: ['Beta'] })
    assert.deepEqual(Object.fromEntries(items), { minetrack_hidden_servers: '["Beta"]' })
  })

  test('are shared by servers with the same name', () => {
    const { config, ...payload } = createPayload(createPings(1, 2, 3))
    const servers = config.servers.map((server, serverId) => serverId < 2 ? { ...server, name: 'Shared' } : server)
    const state = reduce(createInitialState({ ...payload, config: { ...config, servers } }))

    const favorite = reduce(state, { type: 'toggleFavorite', serverId: 0 })
    assert.deepEqual(favorite.order, [1, 0, 2])
    assert.deepEqual(reduce(favorite, { type: 'toggleFavorite', serverId: 1 }).preferences.favorites, [])

    const hidden = reduce(state, { type: 'setServerVisible', serverId: 0, visible: false })
    assert.deepEqual(getVisibleNames(hidden), ['Gamma'])
    assert.deepEqual(getVisibleNames(reduce(hidden, { type: 'setServerVisible', serverId: 0, visible: true })), ['Shared', 'Shared', 'Gamma'])
  })

  test('ignore corrupt or foreign values', () => {
    for (const value of ['', '{', 'null', '5', '"Alpha"', '{"0":"Alpha"}']) {
      items.set('minetrack_favorite_servers', value)
      items.set('minetrack_hidden_servers', value)

      assert.deepEqual(loadPreferences(), DEFAULT_PREFERENCES, value)
    }

    items.set('minetrack_favorite_servers', '["Alpha", 1, null, ["Beta"], "Gamma"]')
    assert.deepEqual(loadPreferences()?.favorites, ['Alpha', 'Gamma'])

    for (const value of ['', 'abc', '-1', '3', '99', 'NaN', 'length']) {
      items.set('minetrack_sort_option_index', value)
      assert.equal(loadPreferences()?.sortOptionIndex, 0, value)
    }
  })

  test('drop unknown servers once changed', () => {
    const state = reduce(createReadyState(1, 2), withPreferences({ favorites: ['Removed', 'Beta'] }), { type: 'toggleFavorite', serverId: 0 })

    assert.deepEqual(state.preferences.favorites, ['Alpha', 'Beta'])
  })

  test('are not loaded or saved when the storage is blocked', () => {
    defineStorage({
      get () {
        throw new Error('SecurityError')
      }
    })

    assert.equal(loadPreferences(), null)
    assert.doesNotThrow(() => savePreferences(DEFAULT_PREFERENCES, { ...DEFAULT_PREFERENCES, favorites: ['Alpha'] }))
  })
})

describe('openConnection', () => {
  class FakeWebSocket {
    static instances: FakeWebSocket[] = []

    url: string
    sent: string[] = []
    isClosed = false
    onopen: (() => void) | null = null
    onclose: ((event: { code: number }) => void) | null = null
    onmessage: ((event: { data: string }) => void) | null = null

    constructor (url: string) {
      this.url = url
      FakeWebSocket.instances.push(this)
    }

    send (data: string) {
      this.sent.push(data)
    }

    close () {
      this.isClosed = true
      this.onclose?.({ code: 1005 })
    }

    receive (message: ServerMessage) {
      this.onmessage?.({ data: JSON.stringify(message) })
    }
  }

  const { instances } = FakeWebSocket
  const originalWebSocket = globalThis.WebSocket

  let actions: Action[]
  const dispatch = (action: Action) => {
    actions.push(action)
  }

  const getLatestSocket = () => {
    const socket = instances.at(-1)
    assert.ok(socket)
    return socket
  }

  beforeEach(() => {
    actions = []
    instances.length = 0

    // Newer Node.js versions have a localStorage of their own
    Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: undefined })
    Object.assign(globalThis, { WebSocket: FakeWebSocket, location: { protocol: 'https:', host: 'example.com' } })
    mock.timers.enable({ apis: ['setInterval'] })
  })

  afterEach(() => {
    mock.timers.reset()
    Object.assign(globalThis, { WebSocket: originalWebSocket })
    Reflect.deleteProperty(globalThis, 'location')
    Reflect.deleteProperty(globalThis, 'localStorage')
  })

  test('requests the history graph only if there will be one', () => {
    openConnection(dispatch)

    const socket = getLatestSocket()
    assert.equal(socket.url, 'wss://example.com')

    socket.receive({ message: 'init', ...createPayload([], { isGraphVisible: false }) })
    assert.deepEqual(socket.sent, [])

    socket.receive({ message: 'init', ...createPayload([]) })
    assert.deepEqual(socket.sent, ['requestHistoryGraph'])
  })

  test('dispatches the received messages', () => {
    openConnection(dispatch)

    const socket = getLatestSocket()
    socket.onopen?.()
    socket.receive({ message: 'init', ...createPayload([]) })
    socket.receive({ message: 'updateServers', timestamp: 1, updateHistoryGraph: false, updates: [] })
    socket.receive({ message: 'historyGraph', timestamps: [], graphData: [] })

    // No preferences are loaded since there is no storage
    assert.deepEqual(actions.map(action => action.type), ['caption', 'init', 'updateServers', 'historyGraph'])
  })

  test('reconnects with an increasing delay', () => {
    openConnection(dispatch)

    for (const delaySeconds of [1, 4, 9, 16, 25, 30, 30]) {
      const connectionCount = instances.length
      getLatestSocket().onclose?.({ code: 1006 })

      mock.timers.tick((delaySeconds - 1) * 1000)
      assert.equal(instances.length, connectionCount)

      mock.timers.tick(1000)
      assert.equal(instances.length, connectionCount + 1)
    }

    getLatestSocket().onopen?.()
    actions = []
    getLatestSocket().onclose?.({ code: 1011 })
    mock.timers.tick(1000)

    assert.deepEqual(actions, [
      { type: 'disconnected', caption: 'Disconnected due to error.' },
      { type: 'caption', caption: 'Reconnecting...' }
    ])
  })

  test('closing it is not handled as a lost connection', () => {
    openConnection(dispatch)()

    mock.timers.tick(60000)
    assert.equal(getLatestSocket().isClosed, true)
    assert.equal(instances.length, 1)
    assert.deepEqual(actions, [])
  })

  test('closing it stops a scheduled reconnect', () => {
    const close = openConnection(dispatch)
    getLatestSocket().onclose?.({ code: 1006 })
    close()

    mock.timers.tick(60000)
    assert.equal(instances.length, 1)
  })

  test('closing it after a reconnect closes the new connection', () => {
    const close = openConnection(dispatch)
    getLatestSocket().onclose?.({ code: 1006 })
    mock.timers.tick(1000)
    close()

    assert.equal(instances.length, 2)
    assert.equal(getLatestSocket().isClosed, true)

    mock.timers.tick(60000)
    assert.equal(instances.length, 2)
  })
})
