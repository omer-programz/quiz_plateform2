import { Router } from 'express'
import jwt from 'jsonwebtoken'
import { createHash } from 'node:crypto'
import { reviewAnswers } from './grading.js'
import { AppDataSource } from './data-source.js'
import { Attempt } from './entities.js'
import {
  EXAM_GRACE_MS, attemptView, finalize, finalizeExpiredExam, lockAttempt, lockSession, resultView, shuffle, verifyAttemptToken,
} from './attempt-state.js'
import { HttpError } from './http-errors.js'
import { requireQuizWindow } from './quiz-schedule.js'

const NAME_RULE = /^[\p{L}\s]{3,50}$/u
const ANTI_CHEAT_REASONS = new Set([
  'Tab changed or window minimized', 'Switched to another window', 'Left fullscreen',
  'Screen size was changed', 'Page reloaded',
])

export const attemptsRouter = Router()

function historyHash(value) {
  const code = typeof value === 'string' ? value.trim().toLowerCase() : ''
  if (!/^[a-f0-9]{32}$/.test(code)) throw new HttpError(400, 'Enter your 32-character private results code')
  return createHash('sha256').update(code).digest('hex')
}

// A classroom code or roll number is not an authentication credential.
attemptsRouter.post('/history', async (req, res) => {
  res.set('Cache-Control', 'no-store')
  const hash = historyHash(req.body?.historyCode)
  const rollNumber = String(req.body?.rollNumber ?? '').trim().toUpperCase()
  if (!/^[A-Z0-9][A-Z0-9._/-]{0,39}$/.test(rollNumber)) throw new HttpError(400, 'Enter a valid roll number')
  const code = String(req.body?.code ?? '').trim()
  if (code && !/^\d{6}$/.test(code)) throw new HttpError(400, 'Quiz code must be 6 digits')
  const attempts = await AppDataSource.transaction(async (manager) => {
    const records = await manager.getRepository(Attempt).find({
      where: { historyCodeHash: hash, rollNumber, ...(code ? { session: { code } } : {}) },
      relations: { session: { quiz: { questions: true } } },
      order: { startedAt: 'DESC', id: 'DESC' },
    })
    const results = []
    for (let attempt of records) {
      if (attempt.status === 'in-progress' && attempt.session.quiz.mode === 'exam' &&
          Date.now() >= attempt.endsAt.getTime() + EXAM_GRACE_MS) {
        attempt = await lockAttempt(manager, attempt.id)
        if (!attempt) continue
        await finalizeExpiredExam(manager, attempt)
      }
      const result = resultView(attempt)
      // History never reveals an answer key or per-question correctness while other students may be taking the quiz.
      delete result.review
      if (attempt.status === 'submitted' && !result.resultsHidden && result.grading) {
        result.review = reviewAnswers(attempt, attempt.session.quiz).map((answer) => ({
          ...answer, correctIndex: null, marksAwarded: null, feedback: '',
          status: answer.status === 'unanswered' ? 'unanswered' : 'selected',
        }))
      }
      results.push({ ...result, id: attempt.id, code: attempt.session.code, startedAt: attempt.startedAt, submittedAt: attempt.submittedAt })
    }
    return results
  })
  res.json({ attempts })
})

attemptsRouter.post('/start', async (req, res) => {
  const code = String(req.body?.code || '')
  const name = String(req.body?.name || '').trim().replace(/\s+/g, ' ')
  if (!/^\d{6}$/.test(code)) throw new HttpError(400, 'Join code must be 6 digits')
  const rollNumber = String(req.body?.rollNumber ?? '').trim().toUpperCase()
  if (!/^[A-Z0-9][A-Z0-9._/-]{0,39}$/.test(rollNumber)) throw new HttpError(400, 'Enter a valid roll number')
  if (!NAME_RULE.test(name)) throw new HttpError(400, 'Name must be 3 to 50 letters')

  const historyCodeHash = req.body?.historyCode == null ? null : historyHash(req.body.historyCode)
  const attempt = await AppDataSource.transaction(async (manager) => {
    const session = await lockSession(manager, code)
    if (!session || session.status !== 'open') throw new HttpError(404, 'Invalid join code')
    const quiz = session.quiz
    const now = Date.now()
    requireQuizWindow(quiz, now)
    const isLive = quiz.mode === 'live'
    if (isLive && session.livePhase === 'question') throw new HttpError(409, 'This live quiz has already started')
    if (!quiz.questions.length) throw new HttpError(400, 'This quiz has no questions')

    const duplicates = await manager.query(
      `SELECT a.id FROM attempts a JOIN sessions s ON s.id = a.session_id
       WHERE s.quiz_id = $1 AND a."rollNumber" = $2 LIMIT 1`, [quiz.id, rollNumber],
    )
    if (duplicates.length) throw new HttpError(409, 'This roll number has already attempted this quiz')

    const questions = isLive ? [...quiz.questions].sort((a, b) => a.position - b.position) : shuffle(quiz.questions)
    const order = questions.map((question) => ({
      id: question.id,
      options: (question.type || 'mcq') === 'mcq' ? shuffle([0, 1, 2, 3]) : [],
    }))
    const totalMarks = questions.reduce((sum, question) => sum + (question.marks || 1), 0)
    const plannedSeconds = questions.reduce((sum, question) => sum + (question.seconds || quiz.secondsPerQuestion), 0)
    const durationMs = (quiz.durationSeconds ? quiz.durationSeconds : plannedSeconds) * 1000
    const endsAt = new Date(Math.min(now + durationMs, quiz.closesAt?.getTime() ?? Infinity))
    const firstQuestion = questions[0]
    const questionEndsAt = !isLive && firstQuestion.seconds
      ? new Date(Math.min(now + firstQuestion.seconds * 1000, endsAt.getTime()))
      : null
    return manager.getRepository(Attempt).save({
      studentName: name, rollNumber, historyCodeHash, order, answers: {}, grades: {},
      currentQuestionPosition: 0, questionEndsAt,
      status: isLive ? 'waiting' : 'in-progress',
      total: totalMarks, startedAt: new Date(now), endsAt, session,
    })
  })

  const attemptToken = jwt.sign(
    { kind: 'attempt', attemptId: attempt.id },
    process.env.JWT_SECRET,
    { expiresIn: attempt.session.quiz.gradingMode === 'evaluation' || attempt.session.quiz.questions.some((question) => (question.type || 'mcq') !== 'mcq') ? '7d' : '12h', algorithm: 'HS256' },
  )
  if (attempt.status === 'waiting') req.app.get('liveChanged')(code)
  res.status(201).json({ ...attemptView(attempt), attemptToken })
})

attemptsRouter.use((req, res, next) => {
  const token = req.headers.authorization?.match(/^Bearer (.+)$/)?.[1]
  try { req.attemptId = verifyAttemptToken(token) }
  catch { throw new HttpError(401, 'Invalid attempt token') }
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

attemptsRouter.post('/history/link', async (req, res) => {
  res.set('Cache-Control', 'no-store')
  const hash = historyHash(req.body?.historyCode)
  await withAttempt(req.attemptId, async (manager, attempt) => {
    if (attempt.historyCodeHash && attempt.historyCodeHash !== hash) throw new HttpError(409, 'This attempt already has a private results code')
    if (!attempt.rollNumber) throw new HttpError(409, 'This older attempt has no roll number')
    await manager.getRepository(Attempt).update(attempt.id, { historyCodeHash: hash })
  })
  res.json({ linked: true })
})

attemptsRouter.get('/me', async (req, res) => {
  const data = await withAttempt(req.attemptId, (manager, attempt) => attemptView(attempt))
  res.json(data)
})

attemptsRouter.put('/answer', async (req, res) => {
  const { questionId, optionIndex, textAnswer } = req.body || {}
  if (!Number.isInteger(questionId)) throw new HttpError(400, 'Invalid question')
  const failure = await withAttempt(req.attemptId, async (manager, attempt) => {
    if (attempt.status !== 'in-progress') return 'This quiz is not accepting answers'
    const session = attempt.session
    const quiz = session.quiz
    requireQuizWindow(quiz)
    const question = quiz.questions.find((item) => item.id === questionId)
    if (!question) throw new HttpError(400, 'Unknown question')
    const type = question.type || 'mcq'
    if (type === 'mcq') {
      if (!Number.isInteger(optionIndex) || optionIndex < 0 || optionIndex > 3) throw new HttpError(400, 'Choose a valid option')
    } else {
      if (typeof textAnswer !== 'string' || textAnswer.length > 30000) throw new HttpError(400, 'Enter a valid written answer')
      const wordCount = textAnswer.trim() ? textAnswer.trim().split(/\s+/).length : 0
      if (question.maxWords && wordCount > question.maxWords) throw new HttpError(400, `This answer exceeds the ${question.maxWords}-word limit`)
    }

    if (quiz.mode === 'live') {
      const item = attempt.order[session.liveQuestion]
      if (session.livePhase !== 'question' || item?.id !== questionId || Date.now() >= session.liveEndsAt.getTime()) {
        return 'This question is no longer accepting answers'
      }
    } else {
      const timedQuestions = attempt.order.some((item) => {
        const q = quiz.questions.find((candidate) => candidate.id === item.id)
        return Boolean(q?.seconds)
      })
      if (timedQuestions && attempt.order[attempt.currentQuestionPosition || 0]?.id !== questionId) {
        return 'Answer the current question before moving on'
      }
      if (timedQuestions && attempt.questionEndsAt && Date.now() >= attempt.questionEndsAt.getTime()) {
        return 'This question timer has ended'
      }
      if (!attempt.order.some((item) => item.id === questionId)) throw new HttpError(400, 'Unknown question')
    }

    const answers = { ...attempt.answers, [questionId]: type === 'mcq' ? optionIndex : textAnswer.trim() }
    await manager.getRepository(Attempt).update(attempt.id, { answers })
  })
  if (failure) throw new HttpError(409, failure)
  res.json({ saved: true })
})

attemptsRouter.post('/next', async (req, res) => {
  const data = await withAttempt(req.attemptId, async (manager, attempt) => {
    const quiz = attempt.session.quiz
    if (attempt.status !== 'in-progress' || quiz.mode !== 'exam') throw new HttpError(409, 'This attempt cannot advance')
    const position = attempt.currentQuestionPosition || 0
    if (!quiz.questions.some((question) => question.seconds)) throw new HttpError(409, 'This quiz does not use individual question timers')
    if (position >= attempt.order.length - 1) throw new HttpError(409, 'This is the final question')
    const nextPosition = position + 1
    const nextQuestion = quiz.questions.find((question) => question.id === attempt.order[nextPosition].id)
    const now = Date.now()
    const questionEndsAt = nextQuestion.seconds
      ? new Date(Math.min(now + nextQuestion.seconds * 1000, attempt.endsAt.getTime()))
      : null
    await manager.getRepository(Attempt).update(attempt.id, {
      currentQuestionPosition: nextPosition, questionEndsAt,
    })
    attempt.currentQuestionPosition = nextPosition
    attempt.questionEndsAt = questionEndsAt
    return attemptView(attempt)
  })
  res.json(data)
})

attemptsRouter.post('/submit', async (req, res) => {
  const data = await withAttempt(req.attemptId, async (manager, attempt) => {
    if (['submitted', 'cancelled'].includes(attempt.status)) return resultView(attempt)
    const quiz = attempt.session.quiz
    const reason = req.body?.reason
    if (attempt.status === 'waiting') throw new HttpError(409, 'The teacher has not started the quiz')
    const antiCheat = quiz.antiCheat && ANTI_CHEAT_REASONS.has(reason)
    if (quiz.mode === 'live' && !antiCheat) throw new HttpError(409, 'The teacher will finish the live quiz')
    const expired = quiz.mode === 'exam' && Date.now() >= attempt.endsAt.getTime()
    if (!expired && reason === 'Time is up') throw new HttpError(409, 'The quiz timer is still running')
    await finalize(manager, attempt, expired ? 'Time is up' : antiCheat ? reason : 'Submitted by student',
      expired ? attempt.endsAt : new Date())
    return { ...resultView(attempt), code: quiz.mode === 'live' ? attempt.session.code : undefined }
  })
  if (data.code) req.app.get('liveChanged')(data.code)
  const { code, ...result } = data
  res.json(result)
})
