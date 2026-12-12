import { Router } from 'express'
import { AppDataSource } from './data-source.js'
import { Attempt, Session } from './entities.js'
import { requireAuth } from './auth.js'
import { finalize, lockSession } from './attempt-state.js'
import { requireQuizWindow } from './quiz-schedule.js'
import { HttpError } from './http-errors.js'

export const liveRouter = Router()
liveRouter.use(requireAuth)

function verifyHost(session, userId) {
  if (!session || session.quiz.mode !== 'live' || session.quiz.teacher.id !== userId) {
    throw new HttpError(404, 'Live session not found')
  }
}

async function hostView(manager, session) {
  const participants = await manager.getRepository(Attempt).find({
    where: { session: { id: session.id } },
    select: { id: true, studentName: true, status: true },
    order: { studentName: 'ASC' },
  })
  const questions = [...session.quiz.questions].sort((a, b) => a.position - b.position)
  return {
    code: session.code,
    quizId: session.quiz.id,
    title: session.quiz.title,
    phase: session.status === 'closed' ? 'finished' : session.livePhase || 'lobby',
    questionNumber: session.liveQuestion === null ? null : session.liveQuestion + 1,
    questionText: questions[session.liveQuestion]?.text ?? null,
    questionType: questions[session.liveQuestion]?.type || 'mcq',
    questionMarks: questions[session.liveQuestion]?.marks || 1,
    questionSeconds: questions[session.liveQuestion]?.seconds ?? session.quiz.secondsPerQuestion,
    total: questions.length,
    endsAt: session.liveEndsAt,
    serverNow: Date.now(),
    participants,
  }
}

liveRouter.get('/:code', async (req, res) => {
  const view = await AppDataSource.transaction(async (manager) => {
    const session = await lockSession(manager, req.params.code)
    verifyHost(session, req.user.id)
    return hostView(manager, session)
  })
  res.json(view)
})

liveRouter.post('/:code/advance', async (req, res) => {
  const code = req.params.code
  const { action, expectedPhase, expectedQuestion } = req.body || {}
  const view = await AppDataSource.transaction(async (manager) => {
    const session = await lockSession(manager, code)
    verifyHost(session, req.user.id)
    if (session.status === 'closed') return hostView(manager, session)
    const phase = session.livePhase || 'lobby'
    const questions = [...session.quiz.questions].sort((a, b) => a.position - b.position)
    if (expectedPhase !== phase || expectedQuestion !== session.liveQuestion) {
      return hostView(manager, session)
    }
    if (
      !['start', 'next', 'finish'].includes(action) ||
      (action === 'start' && phase !== 'lobby') ||
      (action === 'next' && (phase !== 'question' || session.liveQuestion + 1 >= session.quiz.questions.length))
    ) {
      throw new HttpError(409, 'This action is unavailable for the current question')
    }

    // Serialize teacher transitions with answer writes on every active attempt.
    const rows = await manager.query(
      "SELECT id FROM attempts WHERE session_id = $1 AND status <> 'submitted' ORDER BY id FOR UPDATE",
      [session.id],
    )
    const attemptRepo = manager.getRepository(Attempt)
    const now = new Date()
    if (action !== 'finish') requireQuizWindow(session.quiz, now.getTime())
    if (action === 'start' && !rows.length) throw new HttpError(409, 'Wait for at least one student to join')
    if (action === 'next' && now < session.liveEndsAt) throw new HttpError(409, 'The current question timer is still running')
    const changes = {}
    if (action === 'finish') {
      if (phase === 'lobby') {
        await attemptRepo.update(
          { session: { id: session.id }, status: 'waiting' },
          { status: 'cancelled', reason: 'Lobby cancelled' },
        )
      } else {
        for (const { id } of rows) {
          const attempt = await attemptRepo.findOneByOrFail({ id })
          attempt.session = session
          await finalize(manager, attempt, 'Finished by teacher', now)
        }
      }
      Object.assign(changes, { status: 'closed', livePhase: 'finished', liveEndsAt: null })
    } else {
      const index = action === 'start' ? 0 : session.liveQuestion + 1
      const question = questions[index]
      const duration = question?.seconds || session.quiz.secondsPerQuestion
      const endsAt = new Date(Math.min(now.getTime() + duration * 1000, session.quiz.closesAt?.getTime() ?? Infinity))
      if (action === 'start') {
        for (const { id } of rows) {
          await attemptRepo.update(id, { status: 'in-progress', startedAt: now, endsAt })
        }
      }
      Object.assign(changes, { livePhase: 'question', liveQuestion: index, liveEndsAt: endsAt })
    }
    await manager.getRepository(Session).update(session.id, changes)
    Object.assign(session, changes)
    return hostView(manager, session)
  })

  req.app.get('liveChanged')(code)
  res.json(view)
})
