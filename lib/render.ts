import fs from 'node:fs'
import path from 'node:path'
import { pathToFileURL } from 'node:url'

import type { InitPayload } from '../shared/protocol.ts'

import { logger } from './logger.ts'
import { getErrorStack } from './util.ts'

// See assets/src/entry-server.tsx
export type RenderApp = (initPayload: InitPayload) => string

// Must match the placeholders in assets/index.html
const TEMPLATE_REGEX = /^(?<head>[^]*)<!--app-html-->(?<middle>[^]*)<!--app-state-->(?<tail>[^]*)$/

// Server names and ping errors are external data and must not be able to close the script tag
// "<" only ever occurs within JSON strings, so replacing it with its escape sequence is always safe
function serializeState (initPayload: InitPayload): string {
  return JSON.stringify(initPayload)
    .replace(/</g, '\\u003c')
    .replace(/\u2028/g, '\\u2028')
    .replace(/\u2029/g, '\\u2029')
}

export class PageRenderer {
  private readonly _head: string
  private readonly _middle: string
  private readonly _tail: string
  private readonly _render: RenderApp | undefined

  // Page without any rendered content or state, the browser renders it once the WebSocket is connected
  readonly clientPage: string

  // render may be undefined, in which case the page is left for the browser to render
  constructor (template: string, render: RenderApp | undefined) {
    const parts = template.match(TEMPLATE_REGEX)?.groups

    if (!parts) {
      throw new Error('index.html is missing its app placeholders')
    }

    const { head = '', middle = '', tail = '' } = parts

    this._head = head
    this._middle = middle
    this._tail = tail
    this._render = render

    this.clientPage = head + middle + tail
  }

  // Reads the build once, nothing is read from the disk when handling requests
  // Returns undefined if there is no page to serve at all
  static async load (distDir: string): Promise<PageRenderer | undefined> {
    const templatePath = path.join(distDir, 'client', 'index.html')
    const renderPath = path.join(distDir, 'server', 'entry-server.js')

    const hasTemplate = fs.existsSync(templatePath)
    const hasRender = fs.existsSync(renderPath)

    if (!hasTemplate || !hasRender) {
      logger.log('error', 'The frontend build is missing or incomplete. Run "npm run build" and restart Minetrack.')
    }

    if (!hasTemplate) {
      return
    }

    let render: RenderApp | undefined

    if (hasRender) {
      try {
        const entry: { render: RenderApp } = await import(pathToFileURL(renderPath).href)

        render = entry.render
      } catch (err) {
        logger.log('error', 'Failed to load the server side renderer, pages will be rendered by the browser: %s', getErrorStack(err))
      }
    }

    return new PageRenderer(fs.readFileSync(templatePath, 'utf8'), render)
  }

  renderPage (initPayload: InitPayload): string {
    if (!this._render) {
      return this.clientPage
    }

    const state = serializeState(initPayload)

    // Render from the serialized state since JSON drops undefined values
    // This ensures the browser hydrates the page using the same data
    const appHtml = this._render(JSON.parse(state))

    return `${this._head}${appHtml}${this._middle}<script id="minetrack-state" type="application/json">${state}</script>${this._tail}`
  }
}
