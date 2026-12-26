import { App } from './lib/app.ts'
import { generateColor } from './lib/color.ts'
import { config, servers } from './lib/config.ts'
import { logger } from './lib/logger.ts'
import { PageRenderer } from './lib/render.ts'
import { DIST_DIR } from './lib/server.ts'
import { ServerRegistration } from './lib/servers.ts'

const app = new App(await PageRenderer.load(DIST_DIR))

servers.forEach((server, serverId) => {
  // Init a ServerRegistration instance of each entry in servers.json
  app.serverRegistrations.push(new ServerRegistration(app, serverId, {
    ...server,
    // Assign a generated color for each servers.json entry if not manually defined
    // These will be passed to the frontend for use in rendering
    color: server.color || generateColor(serverId)
  }))
})

if (!config.logToDatabase) {
  logger.log('warn', 'Database logging is not enabled. You can enable it by setting "logToDatabase" to true in config.json.')
} else {
  app.loadDatabase()
}

app.handleReady()

for (const signal of ['SIGINT', 'SIGTERM'] as const) {
  process.once(signal, () => {
    logger.log('info', 'Received %s, shutting down', signal)

    app.close()
    process.exit()
  })
}
