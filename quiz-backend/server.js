import { createServer } from 'node:http'
import { AppDataSource } from './data-source.js'
import { clientOrigins, createApp } from './app.js'
import { attachRealtime } from './realtime.js'

async function start() {
  if (!process.env.JWT_SECRET || process.env.JWT_SECRET === 'replace-with-generated-secret' || !process.env.DATABASE_URL) {
    throw new Error('Set JWT_SECRET and DATABASE_URL before starting the server')
  }
  await AppDataSource.initialize()
  const port = Number(process.env.PORT || 5000)
  const app = createApp()
  const server = createServer(app)
  attachRealtime(server, app, clientOrigins)
  server.on('error', (error) => {
    console.error(error.message)
    process.exit(1)
  })
  server.listen(port, '0.0.0.0', () => console.log(`Quiz API listening on port ${port}`))
}

start().catch((error) => {
  console.error('Quiz API failed to start:', error.message)
  process.exit(1)
})
