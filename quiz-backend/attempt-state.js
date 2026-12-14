import { quizClassDetails } from './quiz-schedule.js'
import jwt from 'jsonwebtoken'
import { Attempt, Session } from './entities.js'
import { gradeSummary, reviewAnswers, scoreAttempt, hasAnswer } from './grading.js'

export const EXAM_GRACE_MS = 3000

export function verifyAttemptToken(token) {
  const payload = jwt.verify(token, process.env.JWT_SECRET, { algorithms: ['HS256'] })
  if (payload.kind !== 'attempt' || !Number.isInteger(payload.attemptId)) throw new Error('Invalid attempt token')
  return payload.attemptId
}

export function shuffle(list) {
  const copy = [...list]
  for (let index = copy.length - 1; index > 0; index--) {
    const other = Math.floor(Math.random() * (index + 1))
    ;[copy[index], copy[other]] = [copy[other], copy[index]]
  }
  return copy
}

export async function lockSession(manager, code) {
  const rows = await manager.query('SELECT id FROM sessions WHERE code = $1 FOR UPDATE', [code])
  if (!rows.length) return null
  return manager.getRepository(Session).findOne({
    where: { id: rows[0].id }, relations: { quiz: { questions: true, teacher: true } },
  })
}

export async function lockAttempt(manager, id) {
  const rows = await manager.query('SELECT id FROM attempts WHERE id = $1 FOR UPDATE', [id])
  if (!rows.length) return null
  return manager.getRepository(Attempt).findOne({
    where: { id }, relations: { session: { quiz: { questions: true } } },
  })
}

export function questionView(question, item) {
  const view = {
    id: question.id, text: question.text, type: question.type || 'mcq',
    marks: question.marks || 1, seconds: question.seconds ?? null, maxWords: question.maxWords ?? null,
  }
  if (view.type === 'mcq') {
    view.options = (item.options || []).map((index) => ({ index, text: question.options[index] }))
  }
  return view
}

export function resultView(attempt) {
  const quiz = attempt.session.quiz
  const showResults = quiz.showResults !== false
  const grading = showResults ? gradeSummary(attempt, quiz) : null
  return {
    status: attempt.status, reason: attempt.reason,
    score: showResults ? (grading?.correct ?? null) : null,
    grading, total: attempt.total, quizTitle: quiz.title,
    showResults, resultsHidden: !showResults, historyLinked: Boolean(attempt.historyCodeHash),
    ...quizClassDetails(quiz),
    ...(showResults && attempt.gradePublishedAt ? { review: reviewAnswers(attempt, quiz) } : {}),
  }
}

export async function finalize(manager, attempt, reason, submittedAt = new Date()) {
  if (attempt.status === 'submitted') return
  const quiz = attempt.session.quiz
  const grades = { ...(attempt.grades || {}) }
  for (const question of quiz.questions) {
    if ((question.type || 'mcq') !== 'mcq' && !hasAnswer(attempt.answers?.[question.id])) {
      grades[String(question.id)] = {
        marksAwarded: 0,
        feedback: 'No response submitted. 0 marks awarded.',
      }
    }
  }
  const score = quiz.gradingMode === 'evaluation' ? 0 : scoreAttempt({ ...attempt, grades }, quiz)
  Object.assign(attempt, { status: 'submitted', reason, score, grades, submittedAt })
  await manager.getRepository(Attempt).update(attempt.id, { status: 'submitted', reason, score, grades, submittedAt })
}

export async function finalizeExpiredExam(manager, attempt) {
  if (attempt.status === 'in-progress' && attempt.session.quiz.mode === 'exam' &&
    Date.now() >= attempt.endsAt.getTime() + EXAM_GRACE_MS) {
    await finalize(manager, attempt, 'Time is up', attempt.endsAt)
  }
}

export function attemptView(attempt) {
  const result = resultView(attempt)
  if (['submitted', 'cancelled'].includes(attempt.status)) return result
  const session = attempt.session
  const quiz = session.quiz
  const questions = new Map(quiz.questions.map((question) => [question.id, question]))
  const common = {
    ...result, mode: quiz.mode, antiCheat: quiz.antiCheat,
    preventPaste: quiz.preventPaste !== false, serverNow: Date.now(),
  }
  if (quiz.mode === 'live') {
    const active = attempt.status === 'in-progress' && session.livePhase === 'question'
    const item = active ? attempt.order[session.liveQuestion] : null
    const question = item ? questions.get(item.id) : null
    return {
      ...common,
      questionNumber: active ? session.liveQuestion + 1 : null,
      question: question ? questionView(question, item) : null,
      answer: item ? attempt.answers[String(item.id)] ?? null : null,
      endsAt: active ? session.liveEndsAt : null,
      total: quiz.questions.length,
    }
  }
  const orderedQuestions = attempt.order.map((item) => questionView(questions.get(item.id), item))
  return {
    ...common,
    questions: orderedQuestions,
    answers: attempt.answers,
    currentQuestionPosition: attempt.currentQuestionPosition || 0,
    questionEndsAt: attempt.questionEndsAt,
    endsAt: attempt.endsAt,
    durationSeconds: quiz.durationSeconds,
    total: attempt.total,
  }
}
