import { App } from './lib/app.ts'
import { config, servers } from './lib/config.ts'
import { logger } from './lib/logger.ts'
import { PageRenderer } from './lib/render.ts'
import { DIST_DIR } from './lib/server.ts'
import { ServerRegistration } from './lib/servers.ts'

function generateColor (name: string): string {
  let hash = 0
  for (let i = name.length - 1; i >= 0; i--) {
    hash = name.charCodeAt(i) + ((hash << 5) - hash)
  }

  const color = Math.floor(Math.abs((Math.sin(hash) * 10000) % 1 * 16777216)).toString(16)
  return '#' + color.padStart(6, '0')
}

const app = new App(await PageRenderer.load(DIST_DIR))

servers.forEach((server, serverId) => {
  // Init a ServerRegistration instance of each entry in servers.json
  app.serverRegistrations.push(new ServerRegistration(app, serverId, {
    ...server,
    // Assign a generated color for each servers.json entry if not manually defined
    // These will be passed to the frontend for use in rendering
    color: server.color || generateColor(server.name)
  }))
})

if (!config.logToDatabase) {
  logger.log('warn', 'Database logging is not enabled. You can enable it by setting "logToDatabase" to true in config.json. This requires sqlite3 to be installed.')

  app.handleReady()
} else {
  app.loadDatabase(() => {
    app.handleReady()
  })
}
