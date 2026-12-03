import { Router } from 'express'
import { AppDataSource } from './data-source.js'
import { requireAuth } from './auth.js'
import { HttpError } from './http-errors.js'

export const adminRouter = Router()
adminRouter.use(requireAuth)

adminRouter.get('/overview', async (req, res) => {
  const repo = AppDataSource.getRepository('User')
  const admin = await repo.findOneBy({ id: req.user.id, role: 'admin' })
  if (!admin) throw new HttpError(403, 'Administrator access is required')

  const [accounts, [totals]] = await Promise.all([
    AppDataSource.query(`
      SELECT u.id, u.name, u.email, u.role, u."createdAt",
        COUNT(q.id)::int AS "quizCount"
      FROM users u LEFT JOIN quizzes q ON q.teacher_id = u.id
      GROUP BY u.id ORDER BY u."createdAt" DESC, u.id DESC
    `),
    AppDataSource.query(`
      SELECT (SELECT COUNT(*)::int FROM quizzes) AS quizzes,
        (SELECT COUNT(*)::int FROM sessions) AS sessions,
        (SELECT COUNT(*)::int FROM attempts WHERE status = 'submitted') AS submissions
    `),
  ])
  res.json({ accounts, totals })
})
