import { Router } from 'express'
import { IsNull, Not } from 'typeorm'
import { randomInt } from 'node:crypto'
import { AppDataSource } from './data-source.js'
import { Quiz, Question, Session } from './entities.js'
import { requireAuth } from './auth.js'
import { HttpError } from './http-errors.js'
import { quizClassDetails } from './quiz-schedule.js'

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
  if (!Number.isInteger(seconds) || seconds < 10 || seconds > 600) return 'Default seconds per question must be between 10 and 600'

  const durationSeconds = body.durationSeconds == null || body.durationSeconds === '' ? null : Number(body.durationSeconds)
  if (durationSeconds !== null && (!Number.isInteger(durationSeconds) || durationSeconds < 30 || durationSeconds > 86400)) {
    return 'Overall quiz duration must be between 30 and 86400 seconds'
  }

  const questions = body.questions
  if (!Array.isArray(questions) || questions.length < 1 || questions.length > 100) return 'Add between 1 and 100 questions'
  const normalizedQuestions = []
  for (const q of questions) {
    if (typeof q?.text !== 'string' || !q.text.trim() || q.text.trim().length > 5000) return 'Every question needs text (up to 5000 characters)'
    const type = q.type ?? 'mcq'
    if (!['mcq', 'short', 'long'].includes(type)) return 'Choose a valid question type'
    const marks = q.marks === undefined ? 1 : Number(q.marks)
    if (!Number.isInteger(marks) || marks < 1 || marks > 100) return 'Question marks must be between 1 and 100'
    const questionSeconds = q.seconds == null || q.seconds === '' ? null : Number(q.seconds)
    if (questionSeconds !== null && (!Number.isInteger(questionSeconds) || questionSeconds < 10 || questionSeconds > 3600)) {
      return 'Each question timer must be between 10 and 3600 seconds'
    }
    const expectedAnswer = q.expectedAnswer == null ? null : String(q.expectedAnswer).trim()
    if (expectedAnswer && expectedAnswer.length > 5000) return 'Expected answers must be at most 5000 characters'
    const maxWords = q.maxWords == null || q.maxWords === '' ? null : Number(q.maxWords)
    if (maxWords !== null && (!Number.isInteger(maxWords) || maxWords < 10 || maxWords > 5000)) return 'Word limits must be between 10 and 5000'

    let options = []
    let correct = null
    if (type === 'mcq') {
      if (!Array.isArray(q.options) || q.options.length !== 4 || q.options.some((option) => typeof option !== 'string' || !option.trim())) {
        return 'Multiple-choice questions need exactly 4 non-empty options'
      }
      options = q.options.map((option) => option.trim())
      if (gradingMode === 'automatic' && q.correct == null) return 'Choose a correct option for every multiple-choice question'
      if (q.correct != null && (!Number.isInteger(q.correct) || q.correct < 0 || q.correct >= options.length)) {
        return 'Choose a valid correct option'
      }
      correct = q.correct ?? null
    }
    normalizedQuestions.push({
      text: q.text.trim(), type, options, correct, marks, seconds: questionSeconds,
      expectedAnswer, maxWords,
    })
  }

  return {
    title, mode, gradingMode, antiCheat, seconds, durationSeconds,
    showResults: body.showResults !== false,
    preventPaste: body.preventPaste !== false,
    questions: normalizedQuestions, department, classSection, opensAt, closesAt,
  }
}

function quizFields(checked) {
  return {
    title: checked.title,
    ...quizClassDetails(checked),
    mode: checked.mode,
    gradingMode: checked.gradingMode,
    antiCheat: checked.antiCheat,
    secondsPerQuestion: checked.seconds,
    durationSeconds: checked.durationSeconds,
    showResults: checked.showResults,
    preventPaste: checked.preventPaste,
  }
}

function questionRows(questions, quizId) {
  return questions.map((question, position) => ({
    text: question.text,
    type: question.type,
    options: question.options,
    correctIndex: question.correct,
    marks: question.marks,
    seconds: question.seconds,
    expectedAnswer: question.expectedAnswer,
    maxWords: question.maxWords,
    position,
    quiz: { id: quizId },
  }))
}

router.get('/', async (req, res) => {
  try {
    const search = typeof req.query.search === 'string' ? req.query.search.trim().slice(0, 120) : ''
    const quizRepo = AppDataSource.getRepository(Quiz)
    const archivedOnly = req.query.archived === 'true'
    const quizQuery = quizRepo.createQueryBuilder('quiz')
      .leftJoinAndSelect('quiz.questions', 'question')
      .where('quiz.teacher_id = :teacherId', { teacherId: req.user.id })
      .andWhere(archivedOnly ? 'quiz.archivedAt IS NOT NULL' : 'quiz.archivedAt IS NULL')
      .orderBy('quiz.createdAt', 'DESC')
      .addOrderBy('question.position', 'ASC')

    if (search) {
      quizQuery.andWhere(
        "(LOWER(quiz.title) LIKE :term OR LOWER(COALESCE(quiz.department, '')) LIKE :term OR LOWER(COALESCE(quiz.classSection, '')) LIKE :term)",
        { term: `%${search.toLowerCase()}%` },
      )
    }

    const [quizzes, sessions, usedQuizzes, totalAssessments, liveAssessments, questionsCreated, archivedAssessments] = await Promise.all([
      quizQuery.getMany(),
      AppDataSource.getRepository(Session).find({
        where: { status: 'open', quiz: { teacher: { id: req.user.id } } },
        relations: { quiz: true },
        order: { id: 'DESC' },
      }),
      AppDataSource.query(
        `SELECT DISTINCT s.quiz_id FROM sessions s
         JOIN quizzes q ON q.id = s.quiz_id
         WHERE q.teacher_id = $1`,
        [req.user.id],
      ),
      quizRepo.count({ where: { teacher: { id: req.user.id }, archivedAt: IsNull() } }),
      quizRepo.count({ where: { teacher: { id: req.user.id }, mode: 'live', archivedAt: IsNull() } }),
      AppDataSource.getRepository(Question).createQueryBuilder('question')
        .innerJoin('question.quiz', 'quiz')
        .where('quiz.teacher_id = :teacherId', { teacherId: req.user.id })
        .andWhere('quiz.archivedAt IS NULL')
        .getCount(),
      quizRepo.count({ where: { teacher: { id: req.user.id }, archivedAt: Not(IsNull()) } }),
    ])

    const usedIds = new Set(usedQuizzes.map(({ quiz_id }) => quiz_id))
    const attemptCounts = quizzes.length ? await AppDataSource.query(
      `SELECT s.quiz_id, COUNT(a.id)::int AS attempt_count FROM sessions s
       LEFT JOIN attempts a ON a.session_id = s.id
       WHERE s.quiz_id = ANY($1::int[]) GROUP BY s.quiz_id`, [quizzes.map((quiz) => quiz.id)],
    ) : []
    const attemptCountByQuiz = new Map(attemptCounts.map((row) => [Number(row.quiz_id), Number(row.attempt_count)]))
    const codes = new Map()
    for (const session of sessions) {
      if (!codes.has(session.quiz.id)) codes.set(session.quiz.id, session.code)
    }

    res.json({
      quizzes: quizzes.map((q) => ({
        id: q.id, title: q.title, ...quizClassDetails(q), mode: q.mode,
        gradingMode: q.gradingMode, antiCheat: q.antiCheat, secondsPerQuestion: q.secondsPerQuestion,
        durationSeconds: q.durationSeconds, showResults: q.showResults, preventPaste: q.preventPaste,
        questionCount: q.questions.length, totalMarks: q.questions.reduce((sum, question) => sum + (question.marks || 1), 0),
        joinCode: codes.get(q.id) || null, canEdit: !usedIds.has(q.id), createdAt: q.createdAt,
        archivedAt: q.archivedAt, attemptCount: attemptCountByQuiz.get(q.id) || 0,
      })),
      summary: {
        totalAssessments,
        archivedAssessments,
        liveAssessments,
        activeJoinCodes: new Set(sessions.map((session) => session.quiz.id)).size,
        questionsCreated,
      },
    })
  } catch (err) {
    console.error(err)
    res.status(500).json({ error: 'Something went wrong' })
  }
})

router.get('/:id', async (req, res) => {
  try {
    const id = Number(req.params.id)
    if (!Number.isInteger(id)) return res.status(400).json({ error: 'Invalid quiz id' })
    const quiz = await AppDataSource.getRepository(Quiz).findOne({
      where: { id, teacher: { id: req.user.id } }, relations: { questions: true },
    })
    if (!quiz) return res.status(404).json({ error: 'Quiz not found' })
    const questions = [...quiz.questions].sort((a, b) => a.position - b.position).map((q) => ({
      id: q.id, text: q.text, type: q.type || 'mcq', options: q.options || [],
      correct: q.correctIndex, marks: q.marks || 1, seconds: q.seconds,
      expectedAnswer: q.expectedAnswer || '', maxWords: q.maxWords,
    }))
    res.json({ quiz: {
      id: quiz.id, title: quiz.title, ...quizClassDetails(quiz), mode: quiz.mode,
      gradingMode: quiz.gradingMode, antiCheat: quiz.antiCheat, secondsPerQuestion: quiz.secondsPerQuestion,
      durationSeconds: quiz.durationSeconds, showResults: quiz.showResults, preventPaste: quiz.preventPaste,
      questions, canEdit: !(await AppDataSource.getRepository(Session).existsBy({ quiz: { id } })),
      archivedAt: quiz.archivedAt,
    } })
  } catch (err) {
    console.error(err)
    res.status(500).json({ error: 'Something went wrong' })
  }
})

router.post('/', async (req, res) => {
  try {
    const checked = checkQuizBody(req.body || {})
    if (typeof checked === 'string') return res.status(400).json({ error: checked })
    const saved = await AppDataSource.transaction(async (manager) => {
      const quiz = await manager.getRepository(Quiz).save({ ...quizFields(checked), teacher: { id: req.user.id } })
      await manager.getRepository(Question).save(questionRows(checked.questions, quiz.id))
      return quiz
    })
    res.status(201).json({ quiz: {
      id: saved.id, title: saved.title, questionCount: checked.questions.length,
      totalMarks: checked.questions.reduce((sum, question) => sum + question.marks, 0),
    } })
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
    const rows = await manager.query('SELECT id, "opensAt", "closesAt", "archivedAt" FROM quizzes WHERE id = $1 AND teacher_id = $2 FOR UPDATE', [id, req.user.id])
    if (!rows.length) throw new HttpError(404, 'Quiz not found')
    if (rows[0].archivedAt) throw new HttpError(409, 'Restore this assessment before editing its questions')
    if (await manager.getRepository(Session).existsBy({ quiz: { id } })) throw new HttpError(409, 'Quizzes can be edited until their first session opens')
    const questions = manager.getRepository(Question)
    await manager.getRepository(Quiz).update(id, quizFields(checked))
    await questions.delete({ quiz: { id } })
    await questions.save(questionRows(checked.questions, id))
  })
  res.json({ quiz: {
    id, title: checked.title, questionCount: checked.questions.length,
    totalMarks: checked.questions.reduce((sum, question) => sum + question.marks, 0),
  } })
})

// Metadata remains editable after sessions have started; question content is frozen to protect historical grading.
router.patch('/:id', async (req, res) => {
  const id = Number(req.params.id)
  if (!Number.isInteger(id) || id < 1) throw new HttpError(400, 'Invalid quiz id')
  const body = req.body || {}
  await AppDataSource.transaction(async (manager) => {
    const rows = await manager.query('SELECT id, title, department, "classSection", "opensAt", "closesAt", "archivedAt" FROM quizzes WHERE id = $1 AND teacher_id = $2 FOR UPDATE', [id, req.user.id])
    if (!rows.length) throw new HttpError(404, 'Quiz not found')
    const current = rows[0]
    if (current.archivedAt) throw new HttpError(409, 'Restore this assessment before editing it')
    const updates = {}
    if (Object.hasOwn(body, 'title')) {
      const title = typeof body.title === 'string' ? body.title.trim() : ''
      if (title.length < 3 || title.length > 200) throw new HttpError(400, 'Quiz title must be 3 to 200 characters')
      updates.title = title
    }
    if (Object.hasOwn(body, 'department')) {
      const value = String(body.department ?? '').trim()
      if (value.length > 100) throw new HttpError(400, 'Department must be at most 100 characters')
      updates.department = value || null
    }
    if (Object.hasOwn(body, 'classSection')) {
      const value = String(body.classSection ?? '').trim()
      if (value.length > 100) throw new HttpError(400, 'Class section must be at most 100 characters')
      updates.classSection = value || null
    }
    if (Object.hasOwn(body, 'opensAt') || Object.hasOwn(body, 'closesAt')) {
      const opensAt = Object.hasOwn(body, 'opensAt') ? (body.opensAt ? new Date(body.opensAt) : null) : current.opensAt
      const closesAt = Object.hasOwn(body, 'closesAt') ? (body.closesAt ? new Date(body.closesAt) : null) : current.closesAt
      if ((opensAt || closesAt) && (!opensAt || !closesAt || !Number.isFinite(new Date(opensAt).getTime()) || !Number.isFinite(new Date(closesAt).getTime()) || !(new Date(opensAt) < new Date(closesAt)))) {
        throw new HttpError(400, 'Set a valid opening time and a later closing time')
      }
      const sameDate = (left, right) => left == null && right == null || left != null && right != null && new Date(left).getTime() === new Date(right).getTime()
      const scheduleChanged = !sameDate(opensAt, current.opensAt) || !sameDate(closesAt, current.closesAt)
      if (scheduleChanged) {
        const active = await manager.getRepository(Session).existsBy({ quiz: { id }, status: 'open' })
        if (active) throw new HttpError(409, 'Close the active join code before changing the schedule')
        updates.opensAt = opensAt
        updates.closesAt = closesAt
      }
    }
    if (!Object.keys(updates).length) throw new HttpError(400, 'No editable assessment details were provided')
    await manager.getRepository(Quiz).update(id, updates)
  })
  res.json({ updated: true })
})

router.post('/:id/duplicate', async (req, res) => {
  const id = Number(req.params.id)
  if (!Number.isInteger(id) || id < 1) throw new HttpError(400, 'Invalid quiz id')
  const copy = await AppDataSource.transaction(async (manager) => {
    const original = await manager.getRepository(Quiz).findOne({
      where: { id, teacher: { id: req.user.id } }, relations: { questions: true },
    })
    if (!original) throw new HttpError(404, 'Quiz not found')
    const quiz = await manager.getRepository(Quiz).save({
      title: (original.title + ' (Copy)').slice(0, 200),
      department: original.department, classSection: original.classSection,
      opensAt: null, closesAt: null, mode: original.mode, gradingMode: original.gradingMode,
      antiCheat: original.antiCheat, secondsPerQuestion: original.secondsPerQuestion,
      durationSeconds: original.durationSeconds, showResults: false,
      preventPaste: original.preventPaste, archivedAt: null, teacher: { id: req.user.id },
    })
    const questions = [...original.questions].sort((a, b) => a.position - b.position).map((question) => ({
      text: question.text, type: question.type, options: question.options,
      correctIndex: question.correctIndex, marks: question.marks, seconds: question.seconds,
      expectedAnswer: question.expectedAnswer, maxWords: question.maxWords,
      position: question.position, quiz: { id: quiz.id },
    }))
    await manager.getRepository(Question).save(questions)
    return { id: quiz.id, title: quiz.title }
  })
  res.status(201).json({ quiz: copy })
})

// Archive is reversible and never destroys student submissions.
router.delete('/:id', async (req, res) => {
  const id = Number(req.params.id)
  if (!Number.isInteger(id) || id < 1) throw new HttpError(400, 'Invalid quiz id')
  await AppDataSource.transaction(async (manager) => {
    const rows = await manager.query('SELECT id, mode, "archivedAt" FROM quizzes WHERE id = $1 AND teacher_id = $2 FOR UPDATE', [id, req.user.id])
    if (!rows.length) throw new HttpError(404, 'Quiz not found')
    if (rows[0].archivedAt) return
    if (rows[0].mode === 'live' && await manager.getRepository(Session).existsBy({ quiz: { id }, status: 'open' })) {
      throw new HttpError(409, 'Finish the live session before archiving this assessment')
    }
    await manager.getRepository(Session).update({ quiz: { id }, status: 'open' }, { status: 'closed' })
    await manager.getRepository(Quiz).update(id, { archivedAt: new Date() })
  })
  res.json({ archived: true })
})

router.patch('/:id/restore', async (req, res) => {
  const id = Number(req.params.id)
  if (!Number.isInteger(id) || id < 1) throw new HttpError(400, 'Invalid quiz id')
  const result = await AppDataSource.getRepository(Quiz).update({ id, teacher: { id: req.user.id } }, { archivedAt: null })
  if (!result.affected) throw new HttpError(404, 'Quiz not found')
  res.json({ restored: true })
})

router.delete('/:id/permanent', async (req, res) => {
  const id = Number(req.params.id)
  if (!Number.isInteger(id) || id < 1) throw new HttpError(400, 'Invalid quiz id')
  await AppDataSource.transaction(async (manager) => {
    const rows = await manager.query('SELECT id, "archivedAt" FROM quizzes WHERE id = $1 AND teacher_id = $2 FOR UPDATE', [id, req.user.id])
    if (!rows.length) throw new HttpError(404, 'Quiz not found')
    if (!rows[0].archivedAt) throw new HttpError(409, 'Archive this assessment before permanent deletion')
    const count = await manager.query('SELECT COUNT(a.id)::int AS count FROM sessions s JOIN attempts a ON a.session_id = s.id WHERE s.quiz_id = $1', [id])
    if (Number(count[0].count) > 0) throw new HttpError(409, 'Delete its student submissions first, or keep the assessment archived')
    await manager.getRepository(Quiz).delete(id)
  })
  res.json({ deleted: true })
})

router.post('/:id/session', async (req, res) => {
  const id = Number(req.params.id)
  if (!Number.isInteger(id)) throw new HttpError(400, 'Invalid quiz id')
  const code = await AppDataSource.transaction(async (manager) => {
    const rows = await manager.query('SELECT mode, "archivedAt" FROM quizzes WHERE id = $1 AND teacher_id = $2 FOR UPDATE', [id, req.user.id])
    if (!rows.length) throw new HttpError(404, 'Quiz not found')
    if (rows[0].archivedAt) throw new HttpError(409, 'Restore this assessment before opening a session')
    const live = rows[0].mode === 'live'
    const previous = await manager.query('SELECT id FROM sessions WHERE quiz_id = $1 AND status = $2 FOR UPDATE', [id, 'open'])
    if (live && previous.length) throw new HttpError(409, 'Finish the current live session first')
    await manager.getRepository(Session).update({ quiz: { id }, status: 'open' }, { status: 'closed' })
    for (let attempt = 0; attempt < 20; attempt++) {
      const candidate = String(randomInt(100000, 1000000))
      const inserted = await manager.query(
        `INSERT INTO sessions (code, status, quiz_id, "livePhase") VALUES ($1, 'open', $2, $3)
         ON CONFLICT (code) DO NOTHING RETURNING code`,
        [candidate, id, live ? 'lobby' : null],
      )
      if (inserted.length) return candidate
    }
    throw new Error('Could not create a unique code')
  })
  res.status(201).json({ code })
})

router.post('/:id/session/close', async (req, res) => {
  const id = Number(req.params.id)
  if (!Number.isInteger(id) || id < 1) throw new HttpError(400, 'Invalid quiz id')

  const closedSessionId = await AppDataSource.transaction(async (manager) => {
    const quizzes = await manager.query(
      'SELECT id, mode FROM quizzes WHERE id = $1 AND teacher_id = $2 FOR UPDATE',
      [id, req.user.id],
    )
    if (!quizzes.length) throw new HttpError(404, 'Assessment not found')
    if (quizzes[0].mode === 'live') {
      throw new HttpError(409, 'Finish a live session from its live room so enrolled students are finalized safely')
    }

    const sessions = await manager.query(
      "SELECT id FROM sessions WHERE quiz_id = $1 AND status = 'open' ORDER BY id DESC LIMIT 1 FOR UPDATE",
      [id],
    )
    if (!sessions.length) throw new HttpError(409, 'This assessment has no active join code')

    await manager.getRepository(Session).update(sessions[0].id, { status: 'closed' })
    return sessions[0].id
  })

  res.json({ closed: true, sessionId: closedSessionId })
})

export default router

export const sessionsRouter = Router()
sessionsRouter.get('/:code', async (req, res) => {
  try {
    const code = req.params.code
    if (!/^\d{6}$/.test(code)) return res.status(400).json({ error: 'Join code must be 6 digits' })
    const session = await AppDataSource.getRepository(Session).findOne({
      where: { code }, relations: { quiz: { questions: true } },
    })
    if (!session || session.status !== 'open' || session.quiz.archivedAt) return res.status(404).json({ error: 'Invalid join code' })
    if (session.quiz.mode === 'live' && session.livePhase === 'question') {
      return res.status(409).json({ error: 'This live quiz has already started' })
    }
    res.json({
      code: session.code, quizTitle: session.quiz.title, ...quizClassDetails(session.quiz),
      serverNow: Date.now(), mode: session.quiz.mode, antiCheat: session.quiz.antiCheat,
      secondsPerQuestion: session.quiz.secondsPerQuestion, durationSeconds: session.quiz.durationSeconds,
      showResults: session.quiz.showResults, preventPaste: session.quiz.preventPaste,
      questionCount: session.quiz.questions.length,
      plannedDurationSeconds: session.quiz.questions.reduce((sum, question) => sum + (question.seconds || session.quiz.secondsPerQuestion), 0),
      totalMarks: session.quiz.questions.reduce((sum, question) => sum + (question.marks || 1), 0),
      questionTypes: session.quiz.questions.map((question) => question.type || 'mcq'),
    })
  } catch (err) {
    console.error(err)
    res.status(500).json({ error: 'Something went wrong' })
  }
})
