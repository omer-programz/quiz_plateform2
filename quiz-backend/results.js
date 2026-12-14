import { Router } from 'express'
import { AppDataSource } from './data-source.js'
import { Attempt, Question, Session, Quiz } from './entities.js'
import { requireAuth } from './auth.js'
import { EXAM_GRACE_MS, finalizeExpiredExam, lockAttempt } from './attempt-state.js'
import { gradeSummary, reviewAnswers, scoreAttempt, hasAnswer } from './grading.js'
import { HttpError } from './http-errors.js'

export const resultsRouter = Router()
resultsRouter.use(requireAuth)

async function withTeacherQuiz(req, action, lock = 'pessimistic_read') {
  const id = Number(req.params.quizId)
  if (!Number.isInteger(id) || id < 1) throw new HttpError(400, 'Invalid quiz id')
  return AppDataSource.transaction(async (manager) => {
    const repo = manager.getRepository(Quiz)
    const quiz = await repo.createQueryBuilder('quiz')
      .where('quiz.id = :id AND quiz.teacher_id = :teacher', { id, teacher: req.user.id })
      .setLock(lock)
      .getOne()
    if (!quiz) throw new HttpError(404, 'Quiz not found')
    quiz.questions = await manager.getRepository(Question).find({
      where: { quiz: { id } }, order: { position: 'ASC' },
    })
    return action(manager, quiz)
  })
}

function attemptResult(attempt, quiz) {
  const grading = gradeSummary(attempt, quiz)
  return {
    id: attempt.id, name: attempt.studentName, rollNumber: attempt.rollNumber,
    status: attempt.status, reason: attempt.reason,
    score: grading?.correct ?? null, grading, total: attempt.total,
    startedAt: attempt.startedAt, submittedAt: attempt.submittedAt,
  }
}

async function getAttempts(manager, quiz) {
  const attempts = await manager.getRepository(Attempt).find({
    where: { session: { quiz: { id: quiz.id } } },
    order: { startedAt: 'DESC', id: 'DESC' },
  })
  if (quiz.mode === 'exam') {
    for (const [index, attempt] of attempts.entries()) {
      if (attempt.status === 'in-progress' && Date.now() >= attempt.endsAt.getTime() + EXAM_GRACE_MS) {
        const updated = await lockAttempt(manager, attempt.id)
        await finalizeExpiredExam(manager, updated)
        attempts[index] = updated
      }
    }
  }
  return attempts
}

async function publicationStatus(manager, quiz, attempts) {
  const sessions = await manager.getRepository(Session).find({ where: { quiz: { id: quiz.id } } })
  const submitted = attempts.filter((attempt) => attempt.status === 'submitted')
  const active = attempts.filter((attempt) => ['waiting', 'in-progress'].includes(attempt.status))
  const ungraded = submitted.filter((attempt) => !gradeSummary(attempt, quiz))
  const openSessionCount = sessions.filter((session) => session.status === 'open').length
  const blockers = []
  if (!submitted.length) blockers.push('No completed submissions are available to publish yet.')
  if (openSessionCount) blockers.push('Close all active quiz join codes before publishing results.')
  if (active.length) blockers.push('Wait for all active students to submit or for their timers to finish.')
  if (ungraded.length) blockers.push('Complete the answer key and all written-response grading before publishing.')
  return {
    canPublish: blockers.length === 0,
    blockers,
    openSessionCount,
    activeCount: active.length,
    ungradedCount: ungraded.length,
    submittedCount: submitted.length,
  }
}

resultsRouter.get('/:quizId', async (req, res) => {
  const data = await withTeacherQuiz(req, async (manager, quiz) => {
    const attempts = await getAttempts(manager, quiz)
    const finished = attempts.filter((attempt) => attempt.status === 'submitted')
    const results = attempts.map((attempt) => attemptResult(attempt, quiz))
    const gradedIds = new Set(results.filter((attempt) => attempt.grading).map((attempt) => attempt.id))
    const graded = finished.filter((attempt) => gradedIds.has(attempt.id))
    const publication = await publicationStatus(manager, quiz, attempts)
    return {
      quiz: {
        id: quiz.id, title: quiz.title, questionCount: quiz.questions.length, mode: quiz.mode,
        gradingMode: quiz.gradingMode, showResults: quiz.showResults !== false,
        totalMarks: quiz.questions.reduce((sum, question) => sum + (question.marks || 1), 0),
      },
      finishedCount: finished.length, gradedCount: graded.length, attempts: results, publication,
      analysis: quiz.questions.map((question) => ({
        id: question.id, text: question.text, type: question.type || 'mcq',
        marks: question.marks || 1, options: question.options, expectedAnswer: question.expectedAnswer || '',
        correctIndex: question.correctIndex,
        correctCount: (question.type || 'mcq') === 'mcq'
          ? graded.filter((attempt) => attempt.answers[question.id] === question.correctIndex).length
          : null,
      })),
    }
  })
  res.json(data)
})

// Results are released only after every join code is closed and all submitted attempts are graded.
resultsRouter.put('/:quizId/visibility', async (req, res) => {
  if (typeof req.body?.showResults !== 'boolean') throw new HttpError(400, 'Choose whether to show results')
  const showResults = req.body.showResults
  const result = await withTeacherQuiz(req, async (manager, quiz) => {
    if (!showResults) {
      await manager.getRepository(Quiz).update(quiz.id, { showResults: false })
      return { showResults: false, publishedCount: 0 }
    }

    // Lock session and attempt rows so a student cannot join or submit between
    // the readiness check and the publication transaction.
    await manager.query(
      'SELECT id, status FROM sessions WHERE quiz_id = $1 ORDER BY id FOR UPDATE',
      [quiz.id],
    )
    await manager.query(
      `SELECT a.id FROM attempts a JOIN sessions s ON a.session_id = s.id
       WHERE s.quiz_id = $1 ORDER BY a.id FOR UPDATE OF a`, [quiz.id],
    )
    const attempts = await getAttempts(manager, quiz)
    const readiness = await publicationStatus(manager, quiz, attempts)
    if (!readiness.canPublish) throw new HttpError(409, readiness.blockers.join(' '))

    const publishedAt = new Date()
    const finished = attempts.filter((attempt) => attempt.status === 'submitted')
    for (const attempt of finished) {
      await manager.getRepository(Attempt).update(attempt.id, {
        gradePublishedAt: attempt.gradePublishedAt || publishedAt,
      })
    }
    await manager.getRepository(Quiz).update(quiz.id, { showResults: true })
    return { showResults: true, publishedCount: finished.length }
  }, 'pessimistic_write')
  res.json(result)
})

resultsRouter.get('/:quizId/attempts/:attemptId', async (req, res) => {
  const id = Number(req.params.attemptId)
  if (!Number.isInteger(id) || id < 1) throw new HttpError(400, 'Invalid attempt id')
  const result = await withTeacherQuiz(req, async (manager, quiz) => {
    const attempt = await manager.getRepository(Attempt).findOne({
      where: { id, status: 'submitted', session: { quiz: { id: quiz.id } } },
    })
    if (!attempt) throw new HttpError(404, 'Submitted attempt not found')
    return { ...attemptResult(attempt, quiz), review: reviewAnswers(attempt, quiz) }
  })
  res.json(result)
})

function readAnswerKey(body, questions) {
  const mcq = questions.filter((question) => (question.type || 'mcq') === 'mcq')
  const entries = body?.answerKey ?? []
  if (!Array.isArray(entries) || entries.length !== mcq.length) {
    throw new HttpError(400, 'Choose one correct option for every multiple-choice question')
  }
  const answerKey = new Map(entries.map((entry) => [entry?.questionId, entry?.correctIndex]))
  for (const question of mcq) {
    const index = answerKey.get(question.id)
    if (!Number.isInteger(index) || index < 0 || index >= question.options.length) {
      throw new HttpError(400, 'Choose one valid correct option for every multiple-choice question')
    }
  }
  return answerKey
}

resultsRouter.put('/:quizId/grades', async (req, res) => {
  const summary = await withTeacherQuiz(req, async (manager, quiz) => {
    const answerKey = readAnswerKey(req.body, quiz.questions)
    const sessions = await manager.query(
      'SELECT id, status FROM sessions WHERE quiz_id = $1 ORDER BY id FOR UPDATE', [quiz.id],
    )
    if (quiz.mode === 'live' && sessions.some(({ status }) => status === 'open')) {
      throw new HttpError(409, 'Finish the live session before publishing grades')
    }
    await manager.query(
      `SELECT a.id FROM attempts a JOIN sessions s ON a.session_id = s.id
       WHERE s.quiz_id = $1 ORDER BY a.id FOR UPDATE OF a`, [quiz.id],
    )
    const attempts = await getAttempts(manager, quiz)
    if (attempts.some(({ status }) => ['waiting', 'in-progress'].includes(status))) {
      throw new HttpError(409, 'Wait for all students to submit before publishing grades')
    }
    const finished = attempts.filter(({ status }) => status === 'submitted')
    if (!finished.length) throw new HttpError(409, 'There are no submitted attempts to grade')

    for (const question of quiz.questions) {
      if ((question.type || 'mcq') === 'mcq') question.correctIndex = answerKey.get(question.id)
    }
    await manager.getRepository(Question).save(quiz.questions)
    const written = quiz.questions.filter((question) => (question.type || 'mcq') !== 'mcq')
    const gradePublishedAt = new Date()
    for (const attempt of finished) {
      const allWrittenGraded = written.every((question) =>
        !hasAnswer(attempt.answers?.[question.id]) || Object.hasOwn(attempt.grades || {}, String(question.id))
      )
      const published = allWrittenGraded ? gradePublishedAt : null
      await manager.getRepository(Attempt).update(attempt.id, {
        score: scoreAttempt(attempt, quiz), gradePublishedAt: published,
      })
    }
    if (quiz.mode === 'exam') {
      await manager.getRepository(Session).update({ quiz: { id: quiz.id }, status: 'open' }, { status: 'closed' })
    }
    return { gradedCount: finished.length, answerKeySaved: true }
  }, 'pessimistic_write')
  res.json(summary)
})

resultsRouter.put('/:quizId/attempts/:attemptId/grade', async (req, res) => {
  const attemptId = Number(req.params.attemptId)
  if (!Number.isInteger(attemptId) || attemptId < 1) throw new HttpError(400, 'Invalid attempt id')
  const result = await withTeacherQuiz(req, async (manager, quiz) => {
    const attempt = await manager.getRepository(Attempt).findOne({
      where: { id: attemptId, status: 'submitted', session: { quiz: { id: quiz.id } } },
    })
    if (!attempt) throw new HttpError(404, 'Submitted attempt not found')
    const written = quiz.questions.filter((question) => (question.type || 'mcq') !== 'mcq')
    const entries = req.body?.grades
    if (!Array.isArray(entries) || entries.length !== written.length) {
      throw new HttpError(400, 'Grade every written-response question')
    }
    const byId = new Map(entries.map((entry) => [Number(entry?.questionId), entry]))
    const grades = { ...(attempt.grades || {}) }
    for (const question of written) {
      const questionId = String(question.id)
      if (!hasAnswer(attempt.answers?.[question.id])) {
        grades[questionId] = { marksAwarded: 0, feedback: 'No response submitted. 0 marks awarded.' }
        continue
      }
      const entry = byId.get(question.id)
      const marksAwarded = Number(entry?.marksAwarded)
      if (!entry || !Number.isInteger(marksAwarded) || marksAwarded < 0 || marksAwarded > (question.marks || 1)) {
        throw new HttpError(400, 'Marks must be within each question’s mark range')
      }
      const feedback = typeof entry.feedback === 'string' ? entry.feedback.trim().slice(0, 2000) : ''
      grades[questionId] = { marksAwarded, feedback }
    }
    const mcqReady = quiz.gradingMode !== 'evaluation' ||
      quiz.questions.filter((question) => (question.type || 'mcq') === 'mcq').every((question) => Number.isInteger(question.correctIndex))
    const ready = mcqReady && written.every((question) =>
      !hasAnswer(attempt.answers?.[question.id]) || Object.hasOwn(grades, String(question.id))
    )
    attempt.grades = grades
    attempt.gradePublishedAt = ready ? new Date() : null
    attempt.score = scoreAttempt(attempt, quiz)
    await manager.getRepository(Attempt).save(attempt)
    const grading = ready ? gradeSummary(attempt, quiz) : null
    return { graded: ready, score: grading?.correct ?? null, total: attempt.total, grading }
  }, 'pessimistic_write')
  res.json(result)
})


// Correct student identity details without changing the submitted answers.
resultsRouter.patch('/:quizId/attempts/:attemptId', async (req, res) => {
  const attemptId = Number(req.params.attemptId)
  if (!Number.isInteger(attemptId) || attemptId < 1) throw new HttpError(400, 'Invalid attempt id')
  const result = await withTeacherQuiz(req, async (manager, quiz) => {
    const rows = await manager.query(
      `SELECT a.id, a.status FROM attempts a JOIN sessions s ON s.id = a.session_id
       WHERE a.id = $1 AND s.quiz_id = $2 FOR UPDATE OF a`, [attemptId, quiz.id],
    )
    if (!rows.length) throw new HttpError(404, 'Submission not found')
    if (!['submitted', 'cancelled'].includes(rows[0].status)) throw new HttpError(409, 'Only completed submissions can be edited')
    const name = typeof req.body?.name === 'string' ? req.body.name.trim() : ''
    const rollNumber = typeof req.body?.rollNumber === 'string' ? req.body.rollNumber.trim() : ''
    if (name.length < 1 || name.length > 50) throw new HttpError(400, 'Student name must be 1 to 50 characters')
    if (rollNumber.length > 40) throw new HttpError(400, 'Roll number must be at most 40 characters')
    await manager.getRepository(Attempt).update(attemptId, { studentName: name, rollNumber: rollNumber || null })
    return { id: attemptId, name, rollNumber: rollNumber || null }
  }, 'pessimistic_write')
  res.json({ updated: true, attempt: result })
})

// Deleting a submission is explicit and only allowed once the attempt is complete.
resultsRouter.delete('/:quizId/attempts/:attemptId', async (req, res) => {
  const attemptId = Number(req.params.attemptId)
  if (!Number.isInteger(attemptId) || attemptId < 1) throw new HttpError(400, 'Invalid attempt id')
  await withTeacherQuiz(req, async (manager, quiz) => {
    const rows = await manager.query(
      `SELECT a.id, a.status FROM attempts a JOIN sessions s ON s.id = a.session_id
       WHERE a.id = $1 AND s.quiz_id = $2 FOR UPDATE OF a`, [attemptId, quiz.id],
    )
    if (!rows.length) throw new HttpError(404, 'Submission not found')
    if (!['submitted', 'cancelled'].includes(rows[0].status)) throw new HttpError(409, 'Finish or cancel this attempt before deleting it')
    await manager.getRepository(Attempt).delete(attemptId)
  }, 'pessimistic_write')
  res.json({ deleted: true })
})
