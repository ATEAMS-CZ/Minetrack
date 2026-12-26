import type { WebSocket } from 'ws'

import { REQUEST_HISTORY_GRAPH } from '../shared/protocol.ts'
import type { InitPayload, PublicConfig } from '../shared/protocol.ts'

import { config, minecraftVersions } from './config.ts'
import { Database } from './database.ts'
import { messageOf } from './message.ts'
import { PingController } from './ping.ts'
import type { PageRenderer } from './render.ts'
import { Server } from './server.ts'
import type { ServerRegistration } from './servers.ts'
import { TimeTracker } from './time.ts'

export class App {
  readonly serverRegistrations: ServerRegistration[] = []

  readonly pingController: PingController
  readonly server: Server
  readonly timeTracker: TimeTracker

  // Only defined if config->logToDatabase == true
  database?: Database

  // renderer is undefined if the frontend has not been built
  constructor (renderer: PageRenderer | undefined) {
    this.pingController = new PingController(this)
    this.server = new Server(this, renderer)
    this.timeTracker = new TimeTracker()
  }

  loadDatabase (callback: () => void): void {
    const database = new Database(this)

    this.database = database

    // Setup database instance
    database.ensureIndexes(() => {
      database.loadGraphPoints(config.graphDuration, () => {
        database.loadRecords(() => {
          if (config.oldPingsCleanup?.enabled) {
            database.initOldPingsDelete(callback)
          } else {
            callback()
          }
        })
      })
    })
  }

  handleReady (): void {
    this.server.listen(config.site.ip, config.site.port)

    // Allow individual modules to manage their own task scheduling
    this.pingController.schedule()
  }

  handleClientConnection = (client: WebSocket): void => {
    if (config.logToDatabase) {
      client.on('message', message => {
        if (message.toString() === REQUEST_HISTORY_GRAPH) {
          // Send historical graphData built from all serverRegistrations
          const graphData = this.serverRegistrations.map(serverRegistration => serverRegistration.graphData)

          // Send graphData in object wrapper to avoid needing to explicity filter
          // any header data being appended by #messageOf since the graph data is fed
          // directly into the graphing system
          client.send(messageOf('historyGraph', {
            timestamps: this.timeTracker.getGraphPoints(),
            graphData
          }))
        }
      })
    }

    client.send(messageOf('init', this.getInitMessage()))
  }

  // Contains all data needed to render the page
  // Used by both the WebSocket and the server side rendering
  getInitMessage (): InitPayload {
    return {
      config: this.getPublicConfig(),
      timestampPoints: this.timeTracker.getServerGraphPoints(),
      servers: this.serverRegistrations.map(serverRegistration => serverRegistration.getPingHistory())
    }
  }

  private getPublicConfig (): PublicConfig {
    return {
      graphDurationLabel: config.graphDurationLabel || (Math.floor(config.graphDuration / (60 * 60 * 1000)) + 'h'),
      graphMaxLength: TimeTracker.getMaxGraphDataLength(),
      serverGraphMaxLength: TimeTracker.getMaxServerGraphDataLength(),
      servers: this.serverRegistrations.map(serverRegistration => serverRegistration.getPublicData()),
      // Remap minecraftVersion entries into name values
      minecraftVersions: Object.fromEntries(
        Object.entries(minecraftVersions).map(([type, versions]) => [type, versions.map(version => version.name)])
      ),
      isGraphVisible: !!config.logToDatabase
    }
  }
}
