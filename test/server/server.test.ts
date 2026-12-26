import { logs, tempDir } from './setup.ts'

import assert from 'node:assert/strict'
import fs from 'node:fs'
import http from 'node:http'
import path from 'node:path'
import { before, beforeEach, describe, test } from 'node:test'
import type { TestContext } from 'node:test'

import { build } from 'vite'

import type { InitPayload, PublicServerData, ServerPingHistory } from '../../shared/protocol.ts'
import { PageRenderer } from '../../lib/render.ts'
import type { RenderApp } from '../../lib/render.ts'
import { ServerRegistration } from '../../lib/servers.ts'
import { Server, getHashedFaviconUrl } from '../../lib/server.ts'
import { TimeTracker } from '../../lib/time.ts'

const TEMPLATE = '<!DOCTYPE html><html><body><div id="root"><!--app-html--></div><!--app-state--></body></html>'
const CLIENT_PAGE = '<!DOCTYPE html><html><body><div id="root"></div></body></html>'

const LINE_SEPARATOR = '\u2028'
const PARAGRAPH_SEPARATOR = '\u2029'

const EXAMPLE_SERVER: PublicServerData = { name: 'Example', ip: 'localhost', type: 'PC', color: '#ffffff' }

function createPayload (servers: PublicServerData[] = [EXAMPLE_SERVER], pingHistory: ServerPingHistory[] = [{}]): InitPayload {
  return {
    config: {
      graphDurationLabel: '24h',
      graphMaxLength: 1440,
      serverGraphMaxLength: 60,
      servers,
      minecraftVersions: { PC: ['1.7.2'] },
      isGraphVisible: false
    },
    timestampPoints: [],
    servers: pingHistory
  }
}

interface Response {
  status: number | undefined
  headers: http.IncomingHttpHeaders
  body: string
}

function getErrors () {
  return logs.filter(({ level }) => level === 'error')
}

function getErrorMessage () {
  return getErrors().flatMap(({ args }) => args).join(' ')
}

function getEmbeddedState (html: string): string {
  const state = html.match(/<script id="minetrack-state" type="application\/json">(.*?)<\/script>/s)?.[1]
  assert.ok(state !== undefined)
  return state
}

function writeFile (file: string, content: string) {
  fs.mkdirSync(path.dirname(file), { recursive: true })
  fs.writeFileSync(file, content)
}

describe('server', () => {
  const distDir = path.join(tempDir, 'dist')

  before(() => {
    writeFile(path.join(distDir, 'client/index.html'), TEMPLATE)
    writeFile(path.join(distDir, 'client/robots.txt'), 'robots')
    writeFile(path.join(distDir, 'client/assets/index-abc123.js'), 'client')
    writeFile(path.join(distDir, 'server/entry-server.js'), 'export function render (payload) { return "<p>" + payload.servers.length + "</p>" }')
    // Marks the server build as ESM, same as the package.json of this project
    writeFile(path.join(distDir, 'package.json'), '{"type":"module"}')
    writeFile(path.join(tempDir, 'favicons/custom.png'), 'favicon')
    writeFile(path.join(tempDir, 'secret.txt'), 'secret')
  })

  beforeEach(() => {
    logs.length = 0
  })

  // Starts a Server using a fake app and returns its port
  async function listen (t: TestContext, renderer: PageRenderer | undefined): Promise<number> {
    const serverRegistration = new ServerRegistration({ timeTracker: new TimeTracker() }, 0, EXAMPLE_SERVER)
    serverRegistration.updateFavicon('data:image/png;base64,' + Buffer.from('hashed').toString('base64'))

    const { httpServer } = new Server({
      serverRegistrations: [serverRegistration],
      getInitMessage: () => createPayload(),
      handleClientConnection: () => {}
    }, renderer, distDir)

    await new Promise<void>(resolve => httpServer.listen(0, '127.0.0.1', resolve))
    t.after(() => httpServer.close())

    const address = httpServer.address()
    assert.ok(address && typeof address === 'object')
    return address.port
  }

  // The returned function sends raw paths without normalizing them
  async function startServer (t: TestContext, renderer: PageRenderer | undefined) {
    const port = await listen(t, renderer)

    return (path: string, { method = 'GET', headers = {} }: { method?: string, headers?: http.OutgoingHttpHeaders } = {}) => new Promise<Response>((resolve, reject) => {
      http.request({ host: '127.0.0.1', port, path, method, headers, agent: false }, res => {
        const chunks: Buffer[] = []
        res.on('data', chunk => chunks.push(chunk))
        res.on('end', () => resolve({ status: res.statusCode, headers: res.headers, body: Buffer.concat(chunks).toString() }))
      }).on('error', reject).end()
    })
  }

  // Resolves once the server has responded to the frame
  function sendFrame (port: number, frame: Buffer) {
    return new Promise<void>((resolve, reject) => {
      http.request({
        host: '127.0.0.1',
        port,
        headers: {
          Connection: 'Upgrade',
          Upgrade: 'websocket',
          'Sec-WebSocket-Version': '13',
          'Sec-WebSocket-Key': Buffer.alloc(16).toString('base64')
        }
      }).on('upgrade', (_, socket) => {
        socket.on('data', () => {
          socket.destroy()
          resolve()
        }).on('error', reject)
        socket.write(frame)
      }).on('error', reject).end()
    })
  }

  function stubRenderer (render: RenderApp) {
    return new PageRenderer(TEMPLATE, render)
  }

  test('renders the page with the current state', async t => {
    const request = await startServer(t, stubRenderer(payload => `<p>${payload.config.servers[0]?.name}</p>`))
    const res = await request('/')

    assert.equal(res.status, 200)
    assert.equal(res.headers['content-type'], 'text/html; charset=utf-8')
    assert.equal(res.headers['cache-control'], 'no-store')
    assert.match(res.body, /<div id="root"><p>Example<\/p><\/div>/)
    assert.deepEqual(JSON.parse(getEmbeddedState(res.body)), createPayload())
  })

  test('renders the page with a query string', async t => {
    const request = await startServer(t, stubRenderer(() => 'rendered'))

    for (const url of ['/?utm_source=test', '/?', '/?redirect=/other/path']) {
      const res = await request(url)

      assert.equal(res.status, 200, url)
      assert.match(res.body, /<div id="root">rendered<\/div>/, url)
    }
  })

  test('answers HEAD with the same headers and no body', async t => {
    const request = await startServer(t, stubRenderer(() => 'rendered é'))
    const get = await request('/')
    const head = await request('/', { method: 'HEAD' })

    assert.equal(head.status, 200)
    assert.equal(head.body, '')
    assert.equal(head.headers['cache-control'], 'no-store')
    assert.equal(head.headers['content-type'], get.headers['content-type'])
    assert.equal(head.headers['content-length'], String(Buffer.byteLength(get.body)))
  })

  test('does not render for other methods', async t => {
    const request = await startServer(t, stubRenderer(() => 'rendered'))
    const res = await request('/', { method: 'POST' })

    assert.equal(res.status, 404)
    assert.doesNotMatch(res.body, /rendered/)
  })

  test('never serves index.html as a raw template', async t => {
    const request = await startServer(t, stubRenderer(() => 'rendered'))

    for (const url of ['/index.html', '/index.html?a=b', '/%69ndex.html', '/INDEX.HTML', '//index.html', '/index.html#a', '/assets/../index.html', '/assets/%2e%2e/index.html', 'http://localhost/index.html', 'http://localhost//index.html']) {
      const res = await request(url)

      assert.equal(res.status, 200, url)
      assert.match(res.body, /<div id="root">rendered<\/div>/, url)
    }
  })

  test('accepts absolute URLs', async t => {
    const request = await startServer(t, stubRenderer(() => 'rendered'))

    for (const url of ['http://localhost/', 'http://localhost', 'http://localhost?a=/b', 'https://example.com:8080/?a=b']) {
      const res = await request(url)

      assert.equal(res.status, 200, url)
      assert.match(res.body, /<div id="root">rendered<\/div>/, url)
    }

    assert.equal((await request('http://localhost/robots.txt')).body, 'robots')
    assert.equal((await request('http://localhost/missing')).status, 404)
  })

  test('rejects invalid absolute URLs', async t => {
    const request = await startServer(t, stubRenderer(() => 'rendered'))

    for (const url of ['http://[/', 'http://[::1/', 'http://localhost:port/', '*']) {
      assert.equal((await request(url)).status, 400, url)
    }
  })

  test('survives invalid WebSocket frames', async t => {
    const port = await listen(t, stubRenderer(() => 'rendered'))

    // An unmasked text frame and one with invalid UTF-8
    for (const frame of [[0x81, 0x01, 0x41], [0x81, 0x81, 0, 0, 0, 0, 0xff]]) {
      logs.length = 0
      await sendFrame(port, Buffer.from(frame))

      assert.equal(getErrors().length, 1)
      assert.match(getErrorMessage(), /connection failed/)
    }
  })

  test('falls back to the client page when rendering fails', async t => {
    const request = await startServer(t, stubRenderer(() => {
      throw new Error('render failure')
    }))
    const res = await request('/')

    assert.equal(res.status, 200)
    assert.equal(res.headers['cache-control'], 'no-store')
    assert.equal(res.body, CLIENT_PAGE)
    assert.equal(getErrors().length, 1)
    assert.match(getErrorMessage(), /render failure/)
  })

  test('caches hashed assets only', async t => {
    const request = await startServer(t, stubRenderer(() => 'rendered'))

    const asset = await request('/assets/index-abc123.js')
    assert.equal(asset.status, 200)
    assert.equal(asset.body, 'client')
    assert.equal(asset.headers['cache-control'], 'public, max-age=31536000, immutable')

    const file = await request('/robots.txt')
    assert.equal(file.status, 200)
    assert.equal(file.headers['cache-control'], 'public, max-age=0')
  })

  test('does not cache errors for hashed assets', async t => {
    const request = await startServer(t, stubRenderer(() => 'rendered'))

    const missing = await request('/assets/index-missing.js')
    assert.equal(missing.status, 404)
    assert.equal(missing.headers['cache-control'], undefined)

    const invalidRange = await request('/assets/index-abc123.js', { headers: { Range: 'bytes=1000-' } })
    assert.equal(invalidRange.status, 404)
    assert.equal(invalidRange.headers['cache-control'], undefined)
  })

  test('serves favicons', async t => {
    const request = await startServer(t, stubRenderer(() => 'rendered'))

    const custom = await request('/custom.png')
    assert.equal(custom.status, 200)
    assert.equal(custom.body, 'favicon')

    // MD5 of the data URI used by #startServer
    const hashedUrl = getHashedFaviconUrl('6b53ab901c414e6faf08ec2b809ecb7c')
    const hashed = await request(hashedUrl)
    assert.equal(hashed.status, 200)
    assert.equal(hashed.body, 'hashed')
    assert.equal(hashed.headers['content-type'], 'image/png')
    assert.equal(hashed.headers['cache-control'], 'public, max-age=604800')

    assert.equal((await request(getHashedFaviconUrl('f'.repeat(32)))).status, 404)
  })

  test('answers unknown paths with 404', async t => {
    const request = await startServer(t, stubRenderer(() => 'rendered'))

    for (const url of ['/missing', '/assets', '/assets/', '/%']) {
      const res = await request(url)

      assert.equal(res.status, 404, url)
      assert.doesNotMatch(res.body, /rendered/, url)
    }
  })

  test('does not serve files outside of the public directories', async t => {
    const request = await startServer(t, stubRenderer(() => 'rendered'))

    for (const url of ['/../../secret.txt', '/..%2f..%2fsecret.txt', '/%2e%2e/%2e%2e/secret.txt', '/../server/entry-server.js', '/../secret.txt']) {
      const res = await request(url)

      assert.equal(res.status, 404, url)
      assert.doesNotMatch(res.body, /secret<|^secret|export function/, url)
    }
  })

  test('uses the build from the dist directory', async t => {
    const request = await startServer(t, await PageRenderer.load(distDir))

    assert.match((await request('/')).body, /<div id="root"><p>1<\/p><\/div>/)
    assert.equal(getErrors().length, 0)
  })

  test('does not read the build again for each request', async t => {
    const request = await startServer(t, await PageRenderer.load(distDir))

    fs.renameSync(path.join(distDir, 'client/index.html'), path.join(distDir, 'moved.html'))
    t.after(() => fs.renameSync(path.join(distDir, 'moved.html'), path.join(distDir, 'client/index.html')))

    assert.match((await request('/')).body, /<div id="root"><p>1<\/p><\/div>/)
  })

  test('logs a single message when the build is missing', async t => {
    const request = await startServer(t, await PageRenderer.load(path.join(tempDir, 'missing')))

    for (let i = 0; i < 2; i++) {
      const res = await request('/')
      assert.equal(res.status, 503)
      assert.equal(res.headers['cache-control'], 'no-store')
    }

    assert.equal(getErrors().length, 1)
    assert.match(getErrorMessage(), /npm run build/)
  })

  test('serves the client page when only the server build is missing', async t => {
    const clientOnlyDir = path.join(tempDir, 'client-only')
    writeFile(path.join(clientOnlyDir, 'client/index.html'), TEMPLATE)

    const request = await startServer(t, await PageRenderer.load(clientOnlyDir))
    const res = await request('/')

    assert.equal(res.status, 200)
    assert.equal(res.body, CLIENT_PAGE)
    assert.equal(getErrors().length, 1)
    assert.match(getErrorMessage(), /npm run build/)
  })
})

describe('page renderer', () => {
  test('escapes the embedded state', () => {
    const payload = createPayload([
      { ...EXAMPLE_SERVER, name: '</script><script>alert(1)</script>' },
      { ...EXAMPLE_SERVER, name: '<!--<script>' }
    ], [
      { error: { message: LINE_SEPARATOR + PARAGRAPH_SEPARATOR } }
    ])
    const html = new PageRenderer(TEMPLATE, () => '').renderPage(payload)
    const state = getEmbeddedState(html)

    assert.equal(html.match(/<\/script>/g)?.length, 1)
    assert.ok(!state.includes('<'))
    assert.ok(!state.includes(LINE_SEPARATOR))
    assert.ok(!state.includes(PARAGRAPH_SEPARATOR))
    assert.deepEqual(JSON.parse(state), payload)
  })

  test('inserts values containing replacement patterns and placeholders as is', () => {
    const value = '$& $1 $` <!--app-state--> <!--app-html-->'
    const html = new PageRenderer(TEMPLATE, () => value).renderPage(createPayload([{ ...EXAMPLE_SERVER, name: value }]))

    assert.ok(html.includes(`<div id="root">${value}</div>`))
    assert.equal(JSON.parse(getEmbeddedState(html)).config.servers[0].name, value)
  })

  test('renders the same data as the browser hydrates', () => {
    let rendered: InitPayload | undefined
    const renderer = new PageRenderer(TEMPLATE, payload => {
      rendered = payload
      return ''
    })
    const html = renderer.renderPage(createPayload([EXAMPLE_SERVER], [{ recordData: undefined, playerCount: 1 }]))

    assert.deepEqual(rendered, JSON.parse(getEmbeddedState(html)))
    assert.deepEqual(rendered?.servers, [{ playerCount: 1 }])
  })

  test('rejects a template without placeholders', () => {
    assert.throws(() => new PageRenderer('<html></html>', () => ''), /placeholders/)
  })
})

describe('frontend build', () => {
  test('renders the servers', async () => {
    const projectDir = path.join(import.meta.dirname, '../..')
    const distDir = path.join(tempDir, 'frontend')

    fs.cpSync(path.join(projectDir, 'assets/index.html'), path.join(distDir, 'client/index.html'))
    writeFile(path.join(distDir, 'package.json'), '{"type":"module"}')

    await build({
      configFile: path.join(projectDir, 'vite.config.ts'),
      root: path.join(projectDir, 'assets'),
      logLevel: 'error',
      build: { ssr: 'src/entry-server.tsx', outDir: path.join(distDir, 'server') }
    })

    const renderer = await PageRenderer.load(distDir)
    assert.ok(renderer)

    const html = renderer.renderPage(createPayload([
      { ...EXAMPLE_SERVER, name: 'Second' },
      { ...EXAMPLE_SERVER, name: 'First' },
      { ...EXAMPLE_SERVER, name: 'Pending' },
      { ...EXAMPLE_SERVER, name: 'Failed' }
    ], [
      { playerCount: 1234, playerCountHistory: [1234] },
      { playerCount: 56789, playerCountHistory: [56789] },
      { error: { message: 'Pinging...' } },
      { playerCount: null, playerCountHistory: [null] }
    ]))

    // Only what is visible, without the embedded state
    const text = html.replace(/<script.*?<\/script>/gs, '').replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ')

    assert.match(text, /#1 First Players: 56,789 .*#2 Second Players: 1,234 .*#3 Pending Pinging\.\.\. .*#4 Failed Failed to ping/)
    assert.match(text, /58,023/)
  })
})
