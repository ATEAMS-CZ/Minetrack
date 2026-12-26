import http from 'node:http'
import path from 'node:path'
import { format } from 'node:util'

import finalHttpHandler from 'finalhandler'
import serveStatic from 'serve-static'
import { WebSocket, WebSocketServer } from 'ws'

import type { App } from './app.ts'
import { logger } from './logger.ts'
import { ROOT_DIR } from './paths.ts'
import type { PageRenderer } from './render.ts'
import { getErrorStack } from './util.ts'

export const DIST_DIR = path.join(ROOT_DIR, 'dist')

const HASHED_FAVICON_URL_REGEX = /hashedfavicon_([a-z0-9]{32}).png/g

function getRemoteAddr (req: http.IncomingMessage): string | string[] | undefined {
  return req.headers['cf-connecting-ip'] || req.headers['x-forwarded-for'] || req.socket.remoteAddress
}

export function getHashedFaviconUrl (hash: string): string {
  // Format must be compatible with HASHED_FAVICON_URL_REGEX
  return format('/hashedfavicon_%s.png', hash)
}

// Returns the path and query, or undefined if the URL is invalid
function getOriginForm (url = ''): string | undefined {
  // Must not be parsed as a URL, "//index.html" would be treated as a host
  if (url.startsWith('/')) {
    return url
  }

  // Some proxies and monitoring tools send absolute URLs
  const parsedUrl = URL.parse(url)

  return parsedUrl?.pathname.startsWith('/') ? parsedUrl.pathname + parsedUrl.search : undefined
}

export class Server {
  readonly httpServer: http.Server

  private readonly _app: Pick<App, 'serverRegistrations' | 'getInitMessage' | 'handleClientConnection'>
  private readonly _renderer: PageRenderer | undefined
  // Rendered once per ping at most, regardless of the number of requests
  private _page?: Buffer
  private readonly _clientDir: string
  private readonly _wss: WebSocketServer

  constructor (app: Server['_app'], renderer: PageRenderer | undefined, distDir = DIST_DIR) {
    this._app = app
    this._renderer = renderer
    this._clientDir = path.join(distDir, 'client')

    this.httpServer = this.createHttpServer()
    this._wss = this.createWebSocketServer()
  }

  private createHttpServer (): http.Server {
    const hashedAssetsDir = path.join(this._clientDir, 'assets') + path.sep

    const distServeStatic = serveStatic(this._clientDir, {
      index: false,
      redirect: false,
      setHeaders: (res, filePath) => {
        // These files have a content hash in their name and never change
        if (filePath.startsWith(hashedAssetsDir)) {
          res.setHeader('Cache-Control', 'public, max-age=31536000, immutable')
        }
      }
    })
    const faviconsServeStatic = serveStatic('favicons/')

    return http.createServer((req, res) => {
      logger.log('info', '%s requested: %s', getRemoteAddr(req), req.url)

      const url = getOriginForm(req.url)

      if (url === undefined) {
        res.writeHead(400).end()
        return
      }

      // The static handlers throw when they have to parse an invalid absolute URL
      req.url = url

      // Test the URL against a regex for hashed favicon URLs
      // Require only 1 match ([0]) and test its first captured group ([1])
      // Any invalid value or hit miss will pass into static handlers below
      const faviconHash = [...url.matchAll(HASHED_FAVICON_URL_REGEX)]

      if (faviconHash.length === 1 && this.handleFaviconRequest(res, faviconHash[0]?.[1])) {
        return
      }

      if (this.isPageRequest(req.method, url)) {
        this.handlePageRequest(res)
        return
      }

      // Attempt to handle req using distServeStatic, otherwise fail over to faviconServeStatic
      // If faviconServeStatic fails, pass to finalHttpHandler to terminate
      distServeStatic(req, res, () => {
        // The header is already set when a found file is not sent, such as for an invalid range
        // Remove it, otherwise the error response would be cached instead of the file
        if (!res.headersSent) {
          res.removeHeader('Cache-Control')
        }

        faviconsServeStatic(req, res, finalHttpHandler(req, res))
      })
    })
  }

  private isPageRequest (method: string | undefined, url: string): boolean {
    if (method !== 'GET' && method !== 'HEAD') {
      return false
    }

    let pathname
    try {
      pathname = decodeURIComponent(url.replace(/[?#].*$/s, ''))
    } catch (err) {
      // Malformed URLs are rejected by the static handlers
      return false
    }

    // Compare resolved paths so that no spelling of /index.html returns the unrendered template
    const filePath = path.join(this._clientDir, pathname)

    return filePath === this._clientDir + path.sep ||
      filePath.toLowerCase() === path.join(this._clientDir, 'index.html').toLowerCase()
  }

  private handlePageRequest (res: http.ServerResponse): void {
    if (!this._renderer) {
      res.writeHead(503, {
        'Content-Type': 'text/plain; charset=utf-8',
        'Cache-Control': 'no-store'
      }).end('Minetrack has not been built yet.')
      return
    }

    let buf = this._page
    if (!buf) {
      try {
        buf = this._page = Buffer.from(this._renderer.renderPage(this._app.getInitMessage()))
      } catch (err) {
        logger.log('error', 'Failed to render the page, it will be rendered by the browser instead: %s', getErrorStack(err))

        buf = Buffer.from(this._renderer.clientPage)
      }
    }

    // Node.js omits the body itself when responding to HEAD requests
    res.writeHead(200, {
      'Content-Type': 'text/html; charset=utf-8',
      'Content-Length': buf.length,
      'Cache-Control': 'no-store'
    }).end(buf)
  }

  private handleFaviconRequest (res: http.ServerResponse, hash: string | undefined): boolean {
    for (const { favicon } of this._app.serverRegistrations) {
      if (favicon && favicon.hash === hash) {
        const buf = Buffer.from(favicon.dataUri.split(',')[1] ?? '', 'base64')

        res.writeHead(200, {
          'Content-Type': 'image/png',
          'Content-Length': buf.length,
          'Cache-Control': 'public, max-age=604800' // Cache hashed favicon for 7 days
        }).end(buf)

        return true
      }
    }

    return false
  }

  private createWebSocketServer (): WebSocketServer {
    const wss = new WebSocketServer({
      server: this.httpServer
    })

    wss.on('connection', (client, req) => {
      logger.log('info', '%s connected, total clients: %d', getRemoteAddr(req), this.getConnectedClients())

      // Without a listener, any invalid frame would be an uncaught exception
      // The connection is closed by ws itself
      client.on('error', err => {
        logger.log('error', '%s connection failed: %s', getRemoteAddr(req), err.message)
      })

      // Bind disconnect event for logging
      client.on('close', () => {
        logger.log('info', '%s disconnected, total clients: %d', getRemoteAddr(req), this.getConnectedClients())
      })

      // Pass client off to proxy handler
      this._app.handleClientConnection(client)
    })

    return wss
  }

  listen (host: string, port: number): void {
    this.httpServer.listen(port, host)

    logger.log('info', 'Started on %s:%d', host, port)
  }

  close (): void {
    this._wss.clients.forEach(client => client.terminate())
    this.httpServer.close()
    this.httpServer.closeAllConnections()
  }

  broadcast (payload: string): void {
    // Everything visible on the page only changes along with a broadcast
    this._page = undefined

    this._wss.clients.forEach(client => {
      if (client.readyState === WebSocket.OPEN) {
        client.send(payload)
      }
    })
  }

  getConnectedClients (): number {
    let count = 0
    this._wss.clients.forEach(client => {
      if (client.readyState === WebSocket.OPEN) {
        count++
      }
    })
    return count
  }
}
