import { Router } from 'express'
import { randomInt } from 'node:crypto'
import { AppDataSource } from './data-source.js'
import { Quiz, Question, Session } from './entities.js'
import { requireAuth } from './auth.js'
import { HttpError } from './http-errors.js'
import { quizClassDetails } from './quiz-schedule.js'

// ---------- Teacher ke routes (login zaroori) ----------
const router = Router()
router.use(requireAuth)

function checkQuizBody(body) {
  const title = typeof body.title === 'string' ? body.title.trim() : ''
  if (title.length < 3 || title.length > 200) return 'Quiz title must be 3 to 200 characters'

  const department = String(body.department ?? '').trim()
  const classSection = String(body.classSection ?? '').trim()
  if (department.length > 100 || classSection.length > 100) return 'Department and class section must be at most 100 characters'
  const opensAt = body.opensAt ? new Date(body.opensAt) : null
  const closesAt = body.closesAt ? new Date(body.closesAt) : null
  if ((opensAt || closesAt) && (!opensAt || !closesAt || !(opensAt < closesAt))) {
    return 'Set a valid opening time and a later closing time'
  }

  const mode = body.mode === 'live' ? 'live' : 'exam'
  const gradingMode = body.gradingMode ?? 'automatic'
  if (!['automatic', 'evaluation'].includes(gradingMode)) return 'Choose a valid grading mode'
  const antiCheat = body.antiCheat === false ? false : true
  const seconds = body.secondsPerQuestion === undefined ? 60 : Number(body.secondsPerQuestion)
  if (!Number.isInteger(seconds) || seconds < 10 || seconds > 600) {
    return 'Seconds per question must be between 10 and 600'
  }

  const questions = body.questions
  if (!Array.isArray(questions) || questions.length < 1 || questions.length > 100) {
    return 'Add between 1 and 100 questions'
  }
  for (const q of questions) {
    if (typeof q?.text !== 'string' || !q.text.trim()) return 'Every question needs text'
    if (!Array.isArray(q.options) || q.options.length !== 4) {
      return 'Every question needs exactly 4 options'
    }
    if (q.options.some((option) => typeof option !== 'string' || !option.trim())) {
      return 'Options cannot be empty'
    }
    if (gradingMode === 'evaluation' && q.correct == null) continue
    if (!Number.isInteger(q.correct) || q.correct < 0 || q.correct >= q.options.length) {
      return 'Choose a correct option for every question'
    }
  }
  return { title, mode, gradingMode, antiCheat, seconds, questions, department, classSection, opensAt, closesAt }
}

function quizFields(checked) {
  return {
    title: checked.title,
    ...quizClassDetails(checked),
    mode: checked.mode,
    gradingMode: checked.gradingMode,
    antiCheat: checked.antiCheat,
    secondsPerQuestion: checked.seconds,
  }
}

function questionRows(questions, quizId) {
  return questions.map((question, position) => ({
    text: question.text.trim(),
    options: question.options.map((option) => option.trim()),
    correctIndex: question.correct ?? null,
    position,
    quiz: { id: quizId },
  }))
}

// Teacher ke saare quizzes
router.get('/', async (req, res) => {
  try {
    const quizzes = await AppDataSource.getRepository(Quiz).find({
      where: { teacher: { id: req.user.id } },
      relations: { questions: true },
      order: { createdAt: 'DESC' },
    })
    const sessions = await AppDataSource.getRepository(Session).find({
      where: { status: 'open', quiz: { teacher: { id: req.user.id } } },
      relations: { quiz: true },
      order: { id: 'DESC' },
    })
    const usedQuizzes = await AppDataSource.query(
      `SELECT DISTINCT s.quiz_id FROM sessions s
       JOIN quizzes q ON q.id = s.quiz_id WHERE q.teacher_id = $1`,
      [req.user.id],
    )
    const usedIds = new Set(usedQuizzes.map(({ quiz_id }) => quiz_id))
    const codes = new Map()
    for (const session of sessions) {
      if (!codes.has(session.quiz.id)) codes.set(session.quiz.id, session.code)
    }
    res.json({
      quizzes: quizzes.map((q) => ({
        id: q.id,
        title: q.title,
        ...quizClassDetails(q),
        mode: q.mode,
        antiCheat: q.antiCheat,
        secondsPerQuestion: q.secondsPerQuestion,
        questionCount: q.questions.length,
        joinCode: codes.get(q.id) || null,
        canEdit: !usedIds.has(q.id),
        createdAt: q.createdAt,
      })),
    })
  } catch (err) {
    console.error(err)
    res.status(500).json({ error: 'Something went wrong' })
  }
})

// Ek quiz poore sawalon ke saath (sirf us ka malik dekh sakta hai)
router.get('/:id', async (req, res) => {
  try {
    const id = Number(req.params.id)
    if (!Number.isInteger(id)) return res.status(400).json({ error: 'Invalid quiz id' })

    const quiz = await AppDataSource.getRepository(Quiz).findOne({
      where: { id, teacher: { id: req.user.id } },
      relations: { questions: true },
    })
    if (!quiz) return res.status(404).json({ error: 'Quiz not found' })

    const questions = [...quiz.questions]
      .sort((a, b) => a.position - b.position)
      .map((q) => ({ id: q.id, text: q.text, options: q.options, correct: q.correctIndex }))

    res.json({
      quiz: {
        id: quiz.id,
        title: quiz.title,
        ...quizClassDetails(quiz),
        mode: quiz.mode,
        gradingMode: quiz.gradingMode,
        antiCheat: quiz.antiCheat,
        secondsPerQuestion: quiz.secondsPerQuestion,
        questions,
        canEdit: !(await AppDataSource.getRepository(Session).existsBy({ quiz: { id } })),
      },
    })
  } catch (err) {
    console.error(err)
    res.status(500).json({ error: 'Something went wrong' })
  }
})

// Naya quiz banana
router.post('/', async (req, res) => {
  try {
    const checked = checkQuizBody(req.body || {})
    if (typeof checked === 'string') return res.status(400).json({ error: checked })

    const saved = await AppDataSource.transaction(async (manager) => {
      const quiz = await manager.getRepository(Quiz).save({
        ...quizFields(checked),
        teacher: { id: req.user.id },
      })
      await manager.getRepository(Question).save(questionRows(checked.questions, quiz.id))
      return quiz
    })

    res.status(201).json({
      quiz: { id: saved.id, title: saved.title, questionCount: checked.questions.length },
    })
  } catch (err) {
    console.error(err)
    res.status(500).json({ error: 'Something went wrong' })
  }
})

router.put('/:id', async (req, res) => {
  const id = Number(req.params.id)
  if (!Number.isInteger(id)) throw new HttpError(400, 'Invalid quiz id')
  const checked = checkQuizBody(req.body || {})
  if (typeof checked === 'string') throw new HttpError(400, checked)

  await AppDataSource.transaction(async (manager) => {
    const rows = await manager.query(
      'SELECT id FROM quizzes WHERE id = $1 AND teacher_id = $2 FOR UPDATE',
      [id, req.user.id],
    )
    if (!rows.length) throw new HttpError(404, 'Quiz not found')
    if (await manager.getRepository(Session).existsBy({ quiz: { id } })) {
      throw new HttpError(409, 'Quizzes can be edited until their first session opens')
    }
    const questions = manager.getRepository(Question)
    await manager.getRepository(Quiz).update(id, quizFields(checked))
    await questions.delete({ quiz: { id } })
    await questions.save(questionRows(checked.questions, id))
  })
  res.json({ quiz: { id, title: checked.title, questionCount: checked.questions.length } })
})

// Quiz delete karna (sawal, sessions aur attempts bhi khud delete honge)
router.delete('/:id', async (req, res) => {
  try {
    const id = Number(req.params.id)
    if (!Number.isInteger(id)) return res.status(400).json({ error: 'Invalid quiz id' })

    const repo = AppDataSource.getRepository(Quiz)
    const quiz = await repo.findOne({ where: { id, teacher: { id: req.user.id } } })
    if (!quiz) return res.status(404).json({ error: 'Quiz not found' })

    await repo.delete({ id })
    res.json({ deleted: true })
  } catch (err) {
    console.error(err)
    res.status(500).json({ error: 'Something went wrong' })
  }
})

router.post('/:id/session', async (req, res) => {
  const id = Number(req.params.id)
  if (!Number.isInteger(id)) throw new HttpError(400, 'Invalid quiz id')

  const code = await AppDataSource.transaction(async (manager) => {
    const rows = await manager.query(
      'SELECT mode FROM quizzes WHERE id = $1 AND teacher_id = $2 FOR UPDATE',
      [id, req.user.id],
    )
    if (!rows.length) throw new HttpError(404, 'Quiz not found')
    const live = rows[0].mode === 'live'
    const previous = await manager.query(
      'SELECT id FROM sessions WHERE quiz_id = $1 AND status = $2 FOR UPDATE',
      [id, 'open'],
    )
    if (live && previous.length) throw new HttpError(409, 'Finish the current live session first')
    await manager.getRepository(Session).update({ quiz: { id }, status: 'open' }, { status: 'closed' })

    for (let attempt = 0; attempt < 20; attempt++) {
      const candidate = String(randomInt(100000, 1000000))
      const inserted = await manager.query(
        `INSERT INTO sessions (code, status, quiz_id, "livePhase")
         VALUES ($1, 'open', $2, $3) ON CONFLICT (code) DO NOTHING RETURNING code`,
        [candidate, id, live ? 'lobby' : null],
      )
      if (inserted.length) return candidate
    }
    throw new Error('Could not create a unique code')
  })

  res.status(201).json({ code })
})

export default router

// ---------- Student ka public route (login nahi chahiye) ----------
export const sessionsRouter = Router()

// Student join karne se pehle code check karta hai. Sahi jawab yahan nahi bhejte.
sessionsRouter.get('/:code', async (req, res) => {
  try {
    const code = req.params.code
    if (!/^\d{6}$/.test(code)) {
      return res.status(400).json({ error: 'Join code must be 6 digits' })
    }

    const session = await AppDataSource.getRepository(Session).findOne({
      where: { code },
      relations: { quiz: { questions: true } },
    })
    if (!session || session.status !== 'open') {
      return res.status(404).json({ error: 'Invalid join code' })
    }

    if (session.quiz.mode === 'live' && session.livePhase === 'question') {
      return res.status(409).json({ error: 'This live quiz has already started' })
    }

    res.json({
      code: session.code,
      quizTitle: session.quiz.title,
      ...quizClassDetails(session.quiz),
      serverNow: Date.now(),
      mode: session.quiz.mode,
      antiCheat: session.quiz.antiCheat,
      secondsPerQuestion: session.quiz.secondsPerQuestion,
      questionCount: session.quiz.questions.length,
    })
  } catch (err) {
    console.error(err)
    res.status(500).json({ error: 'Something went wrong' })
  }
})
