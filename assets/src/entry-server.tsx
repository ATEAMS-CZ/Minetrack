import { renderToString } from 'react-dom/server'

import type { InitPayload } from '../../shared/protocol.ts'

import { App } from './App.tsx'

// Returns the HTML for the inside of #root, see lib/render.ts
export function render (initPayload: InitPayload): string {
  return renderToString(<App initPayload={initPayload} />)
}
