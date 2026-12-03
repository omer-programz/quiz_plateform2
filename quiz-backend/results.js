import { Router } from 'express'
import { AppDataSource } from './data-source.js'
import { Attempt, Question, Session, Quiz } from './entities.js'
import { requireAuth } from './auth.js'
import { EXAM_GRACE_MS, finalizeExpiredExam, lockAttempt } from './attempt-state.js'
import { gradeSummary, reviewAnswers, scoreAttempt } from './grading.js'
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
      where: { quiz: { id } },
      order: { position: 'ASC' },
    })
    return action(manager, quiz)
  })
}

function attemptResult(attempt, quiz) {
  const grading = gradeSummary(attempt, quiz)
  return {
    id: attempt.id,
    name: attempt.studentName,
    status: attempt.status,
    reason: attempt.reason,
    score: grading?.correct ?? null,
    grading,
    total: attempt.total,
    startedAt: attempt.startedAt,
    submittedAt: attempt.submittedAt,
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

resultsRouter.get('/:quizId', async (req, res) => {
  const data = await withTeacherQuiz(req, async (manager, quiz) => {
    const attempts = await getAttempts(manager, quiz)
    const finished = attempts.filter((attempt) => attempt.status === 'submitted')
    const results = attempts.map((attempt) => attemptResult(attempt, quiz))
    const gradedIds = new Set(results.filter((attempt) => attempt.grading).map((attempt) => attempt.id))
    const graded = finished.filter((attempt) => gradedIds.has(attempt.id))
    return {
      quiz: {
        id: quiz.id, title: quiz.title, questionCount: quiz.questions.length, mode: quiz.mode,
        gradingMode: quiz.gradingMode,
      },
      finishedCount: finished.length,
      gradedCount: graded.length,
      attempts: results,
      analysis: quiz.questions.map((question) => ({
        id: question.id,
        text: question.text,
        options: question.options,
        correctIndex: question.correctIndex,
        correctCount: graded.filter((attempt) => attempt.answers[question.id] === question.correctIndex).length,
      })),
    }
  })
  res.json(data)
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
  if (!Array.isArray(body?.answerKey) || body.answerKey.length !== questions.length) {
    throw new HttpError(400, 'Choose one correct option for every question')
  }
  const answerKey = new Map(body.answerKey.map((entry) => [entry?.questionId, entry?.correctIndex]))
  for (const question of questions) {
    const index = answerKey.get(question.id)
    if (!Number.isInteger(index) || index < 0 || index >= question.options.length) {
      throw new HttpError(400, 'Choose one valid correct option for every question')
    }
  }
  return answerKey
}

resultsRouter.put('/:quizId/grades', async (req, res) => {
  const summary = await withTeacherQuiz(req, async (manager, quiz) => {
    const answerKey = readAnswerKey(req.body, quiz.questions)
    // Freeze enrollment and wait for any concurrent submissions before grading.
    const sessions = await manager.query(
      'SELECT id, status FROM sessions WHERE quiz_id = $1 ORDER BY id FOR UPDATE', [quiz.id],
    )
    if (quiz.mode === 'live' && sessions.some(({ status }) => status === 'open')) {
      throw new HttpError(409, 'Finish the live session before publishing grades')
    }
    await manager.query(
      `SELECT a.id FROM attempts a JOIN sessions s ON a.session_id = s.id
       WHERE s.quiz_id = $1 ORDER BY a.id FOR UPDATE OF a`,
      [quiz.id],
    )
    const attempts = await getAttempts(manager, quiz)
    if (attempts.some(({ status }) => ['waiting', 'in-progress'].includes(status))) {
      throw new HttpError(409, 'Wait for all students to submit before publishing grades')
    }
    const finished = attempts.filter(({ status }) => status === 'submitted')
    if (!finished.length) throw new HttpError(409, 'There are no submitted attempts to grade')

    for (const question of quiz.questions) question.correctIndex = answerKey.get(question.id)
    await manager.getRepository(Question).save(quiz.questions)
    const gradePublishedAt = new Date()
    await manager.getRepository(Attempt).save(finished.map((attempt) => ({
      id: attempt.id, score: scoreAttempt(attempt, quiz), gradePublishedAt,
    })))

    if (quiz.mode === 'exam') {
      await manager.getRepository(Session).update({ quiz: { id: quiz.id }, status: 'open' }, { status: 'closed' })
    }
    return { gradedCount: finished.length }
  }, 'pessimistic_write')
  res.json(summary)
})
