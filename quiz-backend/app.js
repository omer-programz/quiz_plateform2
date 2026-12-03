import express from 'express'
import cors from 'cors'
import { AppDataSource } from './data-source.js'
import authRouter from './auth.js'
import quizzesRouter, { sessionsRouter } from './quizzes.js'
import { attemptsRouter } from './attempts.js'
import { resultsRouter } from './results.js'
import { liveRouter } from './live.js'
import { adminRouter } from './admin.js'
import { apiError } from './http-errors.js'

export const clientOrigins = (process.env.CLIENT_URL || 'http://localhost:5173')
  .split(',').map((origin) => origin.trim()).filter(Boolean)

export function createApp() {
  const app = express()
  app.set('liveChanged', () => {})
  app.disable('x-powered-by')
  app.use(cors({ origin: clientOrigins }))
  app.use(express.json())

  app.get('/api/health', async (req, res) => {
    try {
      await AppDataSource.query('SELECT 1')
      res.json({ status: 'ok', message: 'Quiz API is running' })
    } catch {
      res.status(503).json({ status: 'unavailable' })
    }
  })

  app.use('/api/auth', authRouter)
  app.use('/api/quizzes', quizzesRouter)
  app.use('/api/sessions', sessionsRouter)
  app.use('/api/attempts', attemptsRouter)
  app.use('/api/results', resultsRouter)
  app.use('/api/live', liveRouter)
  app.use('/api/admin', adminRouter)
  app.use('/api', (req, res) => res.status(404).json({ error: 'Endpoint not found' }))
  app.use(apiError)
  return app
}
