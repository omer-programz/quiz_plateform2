import { Router } from 'express'
import jwt from 'jsonwebtoken'
import { AppDataSource } from './data-source.js'
import { Attempt } from './entities.js'
import {
  attemptView, finalize, finalizeExpiredExam, lockAttempt, lockSession, resultView, shuffle, verifyAttemptToken,
} from './attempt-state.js'
import { HttpError } from './http-errors.js'
import { requireQuizWindow } from './quiz-schedule.js'

const NAME_RULE = /^[\p{L}\s]{3,50}$/u
const ANTI_CHEAT_REASONS = new Set([
  'Tab changed or window minimized',
  'Switched to another window',
  'Left fullscreen',
  'Screen size was changed',
  'Page reloaded',
])

export const attemptsRouter = Router()

attemptsRouter.post('/start', async (req, res) => {
  const code = String(req.body?.code || '')
  const name = String(req.body?.name || '').trim().replace(/\s+/g, ' ')
  if (!/^\d{6}$/.test(code)) throw new HttpError(400, 'Join code must be 6 digits')
  const rollNumber = String(req.body?.rollNumber ?? '').trim().toUpperCase()
  if (!/^[A-Z0-9][A-Z0-9._/-]{0,39}$/.test(rollNumber)) throw new HttpError(400, 'Enter a valid roll number')
  if (!NAME_RULE.test(name)) throw new HttpError(400, 'Name must be 3 to 50 letters')

  const attempt = await AppDataSource.transaction(async (manager) => {
    const session = await lockSession(manager, code)
    if (!session || session.status !== 'open') throw new HttpError(404, 'Invalid join code')
    const quiz = session.quiz
    const now = Date.now()
    requireQuizWindow(quiz, now)
    const isLive = quiz.mode === 'live'
    if (isLive && session.livePhase === 'question') {
      throw new HttpError(409, 'This live quiz has already started')
    }
    if (!quiz.questions.length) throw new HttpError(400, 'This quiz has no questions')

    const duplicates = await manager.query(
      `SELECT a.id FROM attempts a JOIN sessions s ON s.id = a.session_id
       WHERE s.quiz_id = $1 AND a."rollNumber" = $2 LIMIT 1`,
      [quiz.id, rollNumber],
    )
    if (duplicates.length) throw new HttpError(409, 'This roll number has already attempted this quiz')

    const questions = isLive ? [...quiz.questions].sort((a, b) => a.position - b.position) : shuffle(quiz.questions)
    const order = questions.map(({ id }) => ({ id, options: shuffle([0, 1, 2, 3]) }))
    return manager.getRepository(Attempt).save({
      studentName: name,
      rollNumber,
      order,
      answers: {},
      status: isLive ? 'waiting' : 'in-progress',
      total: questions.length,
      startedAt: new Date(now),
      endsAt: new Date(Math.min(now + questions.length * quiz.secondsPerQuestion * 1000, quiz.closesAt?.getTime() ?? Infinity)),
      session,
    })
  })

  const attemptToken = jwt.sign(
    { kind: 'attempt', attemptId: attempt.id },
    process.env.JWT_SECRET,
    { expiresIn: attempt.session.quiz.gradingMode === 'evaluation' ? '7d' : '12h', algorithm: 'HS256' },
  )
  if (attempt.status === 'waiting') req.app.get('liveChanged')(code)
  res.status(201).json({ ...attemptView(attempt), attemptToken })
})

attemptsRouter.use((req, res, next) => {
  const token = req.headers.authorization?.match(/^Bearer (.+)$/)?.[1]
  try {
    req.attemptId = verifyAttemptToken(token)
  } catch {
    throw new HttpError(401, 'Invalid attempt token')
  }
  next()
})

async function withAttempt(id, action) {
  return AppDataSource.transaction(async (manager) => {
    const attempt = await lockAttempt(manager, id)
    if (!attempt) throw new HttpError(404, 'Attempt not found')
    await finalizeExpiredExam(manager, attempt)
    return action(manager, attempt)
  })
}

attemptsRouter.get('/me', async (req, res) => {
  const data = await withAttempt(req.attemptId, (manager, attempt) => attemptView(attempt))
  res.json(data)
})

attemptsRouter.put('/answer', async (req, res) => {
  const { questionId, optionIndex } = req.body || {}
  if (!Number.isInteger(questionId)) throw new HttpError(400, 'Invalid question')
  if (!Number.isInteger(optionIndex) || optionIndex < 0 || optionIndex > 3) {
    throw new HttpError(400, 'Invalid option')
  }
  const failure = await withAttempt(req.attemptId, async (manager, attempt) => {
    if (attempt.status !== 'in-progress') return 'This quiz is not accepting answers'
    const session = attempt.session
    requireQuizWindow(session.quiz)
    if (session.quiz.mode === 'live') {
      const item = attempt.order[session.liveQuestion]
      if (session.livePhase !== 'question' || item?.id !== questionId || Date.now() >= session.liveEndsAt.getTime()) {
        return 'This question is no longer accepting answers'
      }
    } else if (!attempt.order.some((item) => item.id === questionId)) {
      throw new HttpError(400, 'Unknown question')
    }

    const answers = { ...attempt.answers, [questionId]: optionIndex }
    await manager.getRepository(Attempt).update(attempt.id, { answers })
  })
  if (failure) throw new HttpError(409, failure)
  res.json({ saved: true })
})

attemptsRouter.post('/submit', async (req, res) => {
  const data = await withAttempt(req.attemptId, async (manager, attempt) => {
    if (['submitted', 'cancelled'].includes(attempt.status)) return resultView(attempt)
    const quiz = attempt.session.quiz
    const reason = req.body?.reason
    if (attempt.status === 'waiting') throw new HttpError(409, 'The teacher has not started the quiz')
    const antiCheat = quiz.antiCheat && ANTI_CHEAT_REASONS.has(reason)
    if (quiz.mode === 'live' && !antiCheat) {
      throw new HttpError(409, 'The teacher will finish the live quiz')
    }
    const expired = quiz.mode === 'exam' && Date.now() >= attempt.endsAt.getTime()
    if (!expired && reason === 'Time is up') throw new HttpError(409, 'The quiz timer is still running')
    await finalize(
      manager,
      attempt,
      expired ? 'Time is up' : antiCheat ? reason : 'Submitted by student',
      expired ? attempt.endsAt : new Date(),
    )
    return { ...resultView(attempt), code: quiz.mode === 'live' ? attempt.session.code : undefined }
  })
  if (data.code) req.app.get('liveChanged')(data.code)
  const { code, ...result } = data
  res.json(result)
})
