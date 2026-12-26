import { StrictMode } from 'react'
import { createRoot, hydrateRoot } from 'react-dom/client'

import type { InitPayload } from '../../shared/protocol.ts'

import { App } from './App.tsx'

import '../css/main.css'

const root = document.getElementById('root')
const stateElement = document.getElementById('minetrack-state')

if (!root) {
  throw new Error('index.html is missing its root element')
}

if (stateElement) {
  // Hydrate with the exact payload the server rendered the page from
  const initPayload: InitPayload = JSON.parse(stateElement.textContent)

  hydrateRoot(root, <StrictMode><App initPayload={initPayload} /></StrictMode>)
} else {
  // The server was unable to render the page, start empty and wait for the WebSocket
  createRoot(root).render(<StrictMode><App initPayload={null} /></StrictMode>)
}
