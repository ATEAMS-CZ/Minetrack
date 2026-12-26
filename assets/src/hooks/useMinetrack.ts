import { useEffect, useReducer, type Dispatch } from 'react'

import { DEFAULT_PREFERENCES, loadPreferences, savePreferences } from '../state/preferences.ts'
import { createInitialState, reducer } from '../state/reducer.ts'

import { REQUEST_HISTORY_GRAPH, type InitPayload, type ServerMessage } from '../../../shared/protocol.ts'
import type { Action, State } from '../state/types.ts'

const SORT_INTERVAL_MILLIS = 5000
const MAX_RECONNECT_DELAY_SECONDS = 30

// The backend is trusted to follow the shared protocol
function parseServerMessage (data: string): ServerMessage {
  return JSON.parse(data)
}

function dispatchStoredPreferences (dispatch: Dispatch<Action>): void {
  const preferences = loadPreferences()

  // Without any storage, the preferences chosen since the page was opened are the only ones there are
  if (preferences) {
    dispatch({ type: 'loadPreferences', preferences })
  }
}

// Keeps a WebSocket connection open and dispatches everything it receives
// Returns a function which closes the connection and stops any reconnection attempts
export function openConnection (dispatch: Dispatch<Action>): () => void {
  let reconnectInterval: ReturnType<typeof setInterval> | undefined
  let reconnectDelayBase = 0

  function connect (): WebSocket {
    const protocol = location.protocol === 'https:' ? 'wss:' : 'ws:'

    let hasRequestedHistoryGraph = false

    // The backend will automatically push data once connected
    const webSocket = new WebSocket(`${protocol}//${location.host}`)

    webSocket.onopen = () => {
      dispatch({ type: 'caption', caption: 'Loading...' })

      // Reset reconnection scheduling since the WebSocket has been established
      reconnectDelayBase = 0
    }

    webSocket.onclose = (event) => {
      // Code 1006 denotes "Abnormal closure", most likely from the server or client losing connection
      // See https://developer.mozilla.org/en-US/docs/Web/API/CloseEvent
      // Treat other codes as active errors (besides connectivity errors) when displaying the message
      dispatch({
        type: 'disconnected',
        caption: event.code === 1006 ? 'Lost connection!' : 'Disconnected due to error.'
      })

      scheduleReconnect()
    }

    webSocket.onmessage = (message: MessageEvent<string>) => {
      const payload = parseServerMessage(message.data)

      switch (payload.message) {
        case 'init':
          dispatch({ type: 'init', payload })

          // Preferences may have been changed by another tab in the meantime
          dispatchStoredPreferences(dispatch)

          // isGraphVisible tells if the backend will ever respond with a graph payload
          if (payload.config.isGraphVisible && !hasRequestedHistoryGraph) {
            hasRequestedHistoryGraph = true

            // Send request as a plain text string to avoid the server needing to parse JSON
            // This is mostly to simplify the backend server's need for error handling
            webSocket.send(REQUEST_HISTORY_GRAPH)
          }
          break

        case 'updateServers':
          dispatch({ type: 'updateServers', payload })
          break

        case 'historyGraph':
          dispatch({ type: 'historyGraph', payload })
          break
      }
    }

    return webSocket
  }

  function scheduleReconnect (): void {
    reconnectDelayBase++

    // Exponential backoff for reconnection attempts
    let delaySeconds = Math.min(reconnectDelayBase * reconnectDelayBase, MAX_RECONNECT_DELAY_SECONDS)

    reconnectInterval = setInterval(() => {
      delaySeconds--

      if (delaySeconds > 0) {
        dispatch({ type: 'caption', caption: `Reconnecting in ${delaySeconds}s...` })
        return
      }

      clearInterval(reconnectInterval)

      dispatch({ type: 'caption', caption: 'Reconnecting...' })

      webSocket = connect()
    }, 1000)
  }

  let webSocket = connect()

  return () => {
    clearInterval(reconnectInterval)

    // Detach the handlers first, closing must not be handled as a lost connection
    webSocket.onopen = webSocket.onclose = webSocket.onmessage = null
    webSocket.close()
  }
}

export function useMinetrack (initPayload: InitPayload | null): [State, Dispatch<Action>] {
  const [state, dispatch] = useReducer(reducer, initPayload, createInitialState)

  const { isReady, preferences } = state

  // Loaded after mounting since the server does not know them and hydration has to match its HTML
  useEffect(() => dispatchStoredPreferences(dispatch), [])

  useEffect(() => {
    // The defaults are only present until something else has been loaded or chosen
    // Saving them would overwrite the stored preferences before they are loaded
    if (preferences !== DEFAULT_PREFERENCES) {
      savePreferences(preferences)
    }
  }, [preferences])

  useEffect(() => openConnection(dispatch), [])

  useEffect(() => {
    if (isReady) {
      const sortInterval = setInterval(() => dispatch({ type: 'sort' }), SORT_INTERVAL_MILLIS)

      return () => clearInterval(sortInterval)
    }
  }, [isReady])

  return [state, dispatch]
}
