import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { createServer } from 'node:http'
import { after, before, test } from 'node:test'
import { once } from 'node:events'
import request from 'supertest'
import { io as connect } from 'socket.io-client'

if (!process.env.TEST_DATABASE_URL) throw new Error('Set TEST_DATABASE_URL to a dedicated PostgreSQL test database')
process.env.DATABASE_URL = process.env.TEST_DATABASE_URL
process.env.JWT_SECRET = randomUUID()
const { createApp } = await import('../app.js')
const { attachRealtime } = await import('../realtime.js')
const { AppDataSource } = await import('../data-source.js')
const { Attempt, Session, User } = await import('../entities.js')

const app = createApp()
const api = request(app)
const users = []
const teacher = testAccount('Teacher')
const otherTeacher = testAccount('Second Teacher')
const questions = [
  { text: 'What is 2 + 2?', options: ['4', '5', '6', '7'], correct: 0 },
  { text: 'What is 3 + 3?', options: ['4', '5', '6', '7'], correct: 2 },
]

function testAccount(name) {
  return { name, email: `${randomUUID()}@example.com`, password: 'Test-only-password' }
}

before(async () => {
  await AppDataSource.initialize()
  for (const account of [teacher, otherTeacher]) {
    const { body } = await api.post('/api/auth/register').send(account).expect(201)
    Object.assign(account, body.user, { token: body.token })
    users.push(account.id)
  }
})

after(async () => {
  if (AppDataSource.isInitialized) {
    const repo = AppDataSource.getRepository(User)
    for (const id of users) await repo.delete(id)
    await AppDataSource.destroy()
  }
})

function startStudent(code, name, rollNumber = name.replace(/\s+/g, '-')) {
  return api.post('/api/attempts/start').send({ code, name, rollNumber })
}

async function createQuiz(mode, antiCheat = true, overrides = {}) {
  const { body } = await api.post('/api/quizzes').auth(teacher.token, { type: 'bearer' })
    .send({ title: 'Semester Test ' + mode, mode, questions, secondsPerQuestion: 10, antiCheat, ...overrides }).expect(201)
  const quizId = body.quiz.id
  const session = await api.post(`/api/quizzes/${quizId}/session`).auth(teacher.token, { type: 'bearer' }).expect(201)
  return { quizId, code: session.body.code }
}

function answer(token, questionId, optionIndex) {
  return api.put('/api/attempts/answer').auth(token, { type: 'bearer' }).send({ questionId, optionIndex })
}

function advance(code, action, expectedPhase, expectedQuestion) {
  return api.post(`/api/live/${code}/advance`).auth(teacher.token, { type: 'bearer' })
    .send({ action, expectedPhase, expectedQuestion })
}

test('teacher authentication and role-protected admin overview', async () => {
  await api.get('/api/health').expect(200)
  await api.post('/api/auth/login').send({ ...teacher, password: 'incorrect' }).expect(401)
  await api.post('/api/auth/register').send(teacher).expect(409)
  await api.post('/api/auth/login').send(teacher).expect(200)
  await api.get('/api/admin/overview').auth(otherTeacher.token, { type: 'bearer' }).expect(403)

  await AppDataSource.getRepository(User).update(teacher.id, { role: 'admin' })
  const { body } = await api.post('/api/auth/login').send(teacher).expect(200)
  assert.equal(body.user.role, 'admin')
  const { body: report } = await api.get('/api/admin/overview').auth(body.token, { type: 'bearer' }).expect(200)
  assert.ok(report.accounts.some((account) => account.id === teacher.id))
  assert.ok(report.accounts.every((account) => !Object.hasOwn(account, 'passwordHash')))
})

test('teacher can edit a quiz until its first session opens', async () => {
  const auth = { type: 'bearer' }
  const created = await api.post('/api/quizzes').auth(teacher.token, auth)
    .send({ title: 'Quiz Draft', mode: 'exam', questions }).expect(201)
  const id = created.body.quiz.id
  const update = { title: 'Edited Quiz', mode: 'exam', questions: [questions[1]] }
  await api.put('/api/quizzes/' + id).auth(otherTeacher.token, auth).send(update).expect(404)
  await api.put('/api/quizzes/' + id).auth(teacher.token, auth).send(update).expect(200)
  const { body } = await api.get('/api/quizzes/' + id).auth(teacher.token, auth).expect(200)
  assert.equal(body.quiz.title, 'Edited Quiz')
  assert.equal(body.quiz.questions[0].text, questions[1].text)
  assert.equal(body.quiz.questions.length, 1)
  assert.equal(body.quiz.canEdit, true)
  await api.post(`/api/quizzes/${id}/session`).auth(teacher.token, auth).expect(201)
  await api.put('/api/quizzes/' + id).auth(teacher.token, auth).send(update).expect(409)
  const { body: list } = await api.get('/api/quizzes').auth(teacher.token, auth).expect(200)
  assert.equal(list.quizzes.find((quiz) => quiz.id === id).canEdit, false)
  assert.ok(list.summary.totalAssessments >= 1)
  assert.ok(list.summary.questionsCreated >= 1)
  assert.equal(typeof list.summary.activeJoinCodes, 'number')

  const { body: searched } = await api.get('/api/quizzes?search=Edited%20Quiz').auth(teacher.token, auth).expect(200)
  assert.deepEqual(searched.quizzes.map((quiz) => quiz.id), [id])
  assert.equal(searched.summary.totalAssessments, list.summary.totalAssessments)
})

test('teacher can close an exam join code without interrupting enrolled attempts', async () => {
  const auth = { type: 'bearer' }
  const { quizId, code } = await createQuiz('exam')
  const { body: student } = await startStudent(code, 'Existing Student').expect(201)

  await api.post(`/api/quizzes/${quizId}/session/close`).auth(otherTeacher.token, auth).expect(404)
  const { body: closed } = await api.post(`/api/quizzes/${quizId}/session/close`)
    .auth(teacher.token, auth).expect(200)
  assert.equal(closed.closed, true)

  await api.get('/api/sessions/' + code).expect(404)
  await startStudent(code, 'New Student').expect(404)

  const firstQuestion = student.questions[0]
  const sourceQuestion = questions.find((question) => question.text === firstQuestion.text)
  const correctOption = firstQuestion.options.find((option) => option.text === sourceQuestion.options[sourceQuestion.correct]).index
  await answer(student.attemptToken, firstQuestion.id, correctOption).expect(200)

  const { body: submitted } = await api.post('/api/attempts/submit')
    .auth(student.attemptToken, auth).send({ reason: 'Submitted by student' }).expect(200)
  assert.equal(submitted.status, 'submitted')
  assert.equal(submitted.score, 1)
})

test('live join codes must be finished through the live host workflow', async () => {
  const auth = { type: 'bearer' }
  const { quizId } = await createQuiz('live')
  await api.post(`/api/quizzes/${quizId}/session/close`).auth(teacher.token, auth)
    .expect(409)
})

test('exam enrollment, shuffled payload, scoring, repeat submission and ownership', async () => {
  const { quizId, code } = await createQuiz('exam')
  await api.get('/api/sessions/' + code).expect(200)
  const duplicate = await Promise.all([startStudent(code, 'Class Student'), startStudent(code, 'class student')])
  assert.deepEqual(duplicate.map(({ status }) => status).sort(), [201, 409])
  const { attemptToken, questions: served } = duplicate.find(({ status }) => status === 201).body
  assert.equal(served.length, 2)
  assert.deepEqual(served[0].options.map((option) => option.index).sort(), [0, 1, 2, 3])
  assert.ok(!Object.hasOwn(served[0], 'correctIndex'))
  await api.get('/api/quizzes').auth(attemptToken, { type: 'bearer' }).expect(401)
  await api.get('/api/attempts/me').auth(teacher.token, { type: 'bearer' }).expect(401)
  await answer(attemptToken, served[0].id, null).expect(400)

  await Promise.all(served.map((question) => answer(
    attemptToken, question.id, questions.find((item) => item.text === question.text).correct,
  ).expect(200)))
  const submit = (reason) => api.post('/api/attempts/submit').auth(attemptToken, { type: 'bearer' }).send({ reason })
  const { body } = await submit('Submitted by student').expect(200)
  assert.equal(body.score, 2)
  const { body: repeat } = await submit('Left fullscreen').expect(200)
  assert.deepEqual(repeat, body)
  await answer(attemptToken, served[0].id, 0).expect(409)

  await api.get('/api/results/' + quizId).auth(otherTeacher.token, { type: 'bearer' }).expect(404)
  const { body: results } = await api.get('/api/results/' + quizId).auth(teacher.token, { type: 'bearer' }).expect(200)
  assert.equal(results.finishedCount, 1)
  assert.deepEqual(results.analysis.map((question) => question.correctCount), [1, 1])
})

test('expired exam finalizes for the teacher even if the student disconnects', async () => {
  const { quizId, code } = await createQuiz('exam')
  const { body } = await startStudent(code, 'Clock Student').expect(201)
  const question = body.questions.find((item) => item.text === questions[0].text)
  await answer(body.attemptToken, question.id, 0).expect(200)
  const attempt = await AppDataSource.getRepository(Attempt).findOneByOrFail({ studentName: 'Clock Student' })
  await AppDataSource.getRepository(Attempt).update(attempt.id, { endsAt: new Date(Date.now() - 5000) })
  const { body: results } = await api.get('/api/results/' + quizId).auth(teacher.token, { type: 'bearer' }).expect(200)
  assert.equal(results.attempts[0].reason, 'Time is up')
  assert.equal(results.attempts[0].score, 1)
})

test('timed-out mixed exams automatically score unanswered written questions as zero', async () => {
  const mixedQuestions = [
    { text: 'Choose the correct option.', options: ['A', 'B', 'C', 'D'], correct: 0, marks: 1 },
    { text: 'Name the SQL command used to retrieve rows.', type: 'short', marks: 1 },
    { text: 'Explain database indexing briefly.', type: 'long', marks: 1 },
  ]
  const { quizId, code } = await createQuiz('exam', false, { questions: mixedQuestions })
  const { body: student } = await startStudent(code, 'Timeout Mixed Student')
  const mcq = student.questions.find((question) => question.type === 'mcq')
  const short = student.questions.find((question) => question.type === 'short')
  const long = student.questions.find((question) => question.type === 'long')
  const correctOption = mcq.options.find((option) => option.text === 'A').index

  await answer(student.attemptToken, mcq.id, correctOption).expect(200)
  await api.put('/api/attempts/answer').auth(student.attemptToken, { type: 'bearer' })
    .send({ questionId: short.id, textAnswer: 'SELECT' }).expect(200)

  const attempt = await AppDataSource.getRepository(Attempt).findOneByOrFail({
    studentName: 'Timeout Mixed Student',
  })
  await AppDataSource.getRepository(Attempt).update(attempt.id, {
    endsAt: new Date(Date.now() - 5000),
  })

  const { body: report } = await api.get('/api/results/' + quizId)
    .auth(teacher.token, { type: 'bearer' }).expect(200)
  const row = report.attempts.find((item) => item.id === attempt.id)
  assert.equal(row.status, 'submitted')
  assert.equal(row.reason, 'Time is up')
  assert.equal(row.grading, null)

  const saved = await AppDataSource.getRepository(Attempt).findOneByOrFail({ id: attempt.id })
  assert.equal(saved.grades[String(long.id)].marksAwarded, 0)
  assert.match(saved.grades[String(long.id)].feedback, /No response submitted/)

  const { body: draftReview } = await api.get('/api/results/' + quizId + '/attempts/' + attempt.id)
    .auth(teacher.token, { type: 'bearer' }).expect(200)
  const unanswered = draftReview.review.find((question) => question.id === long.id)
  assert.equal(unanswered.status, 'unanswered')
  assert.equal(unanswered.marksAwarded, 0)
  assert.equal(draftReview.review.find((question) => question.id === short.id).marksAwarded, null)

  const { body: graded } = await api.put('/api/results/' + quizId + '/attempts/' + attempt.id + '/grade')
    .auth(teacher.token, { type: 'bearer' })
    .send({ grades: [
      { questionId: short.id, marksAwarded: 1, feedback: 'Correct.' },
      { questionId: long.id, marksAwarded: 1, feedback: 'This blank answer must remain zero.' },
    ] }).expect(200)

  assert.equal(graded.graded, true)
  assert.equal(graded.score, 2)
  assert.deepEqual(graded.grading, {
    correct: 2, wrong: 0, unanswered: 1, percent: 66.67, grade: 'D',
  })
  const afterGrading = await AppDataSource.getRepository(Attempt).findOneByOrFail({ id: attempt.id })
  assert.equal(afterGrading.grades[String(long.id)].marksAwarded, 0)
})

test('live lobby broadcasts authenticated changes and serves one timed question at a time', async () => {
  const { quizId, code } = await createQuiz('live', false)
  await advance(code, 'start', 'lobby', null).expect(409)
  const joined = await startStudent(code, 'Live Student').expect(201)
  const { attemptToken } = joined.body
  assert.equal(joined.body.status, 'waiting')
  assert.equal(joined.body.question, null)
  await api.get('/api/live/' + code).auth(otherTeacher.token, { type: 'bearer' }).expect(404)

  const server = createServer(app).listen(0, '127.0.0.1')
  const io = attachRealtime(server, app, [])
  await once(server, 'listening')
  const address = 'http://127.0.0.1:' + server.address().port
  const student = connect(address, { auth: { code, token: attemptToken }, reconnection: false })
  const outsider = connect(address, { auth: { code, token: otherTeacher.token, role: 'host' }, reconnection: false })
  try {
    const [[denied]] = await Promise.all([
      once(outsider, 'connect_error', { signal: AbortSignal.timeout(3000) }),
      once(student, 'connect', { signal: AbortSignal.timeout(3000) }),
    ])
    assert.match(denied.message, /access denied/)
    const changed = once(student, 'live:changed', { signal: AbortSignal.timeout(3000) })
    await advance(code, 'start', 'lobby', null).expect(200)
    await changed
    await startStudent(code, 'Late Student').expect(409)
    const read = () => api.get('/api/attempts/me').auth(attemptToken, { type: 'bearer' }).expect(200)
    const { body: first } = await read()
    assert.equal(first.questionNumber, 1)
    assert.equal(first.question.text, questions[0].text)
    assert.ok(!Object.hasOwn(first, 'questions'))
    await answer(attemptToken, first.question.id, 0).expect(200)
    await advance(code, 'next', 'question', 0).expect(409)
    await AppDataSource.getRepository(Session).update({ code }, { liveEndsAt: new Date(Date.now() - 1000) })
    await answer(attemptToken, first.question.id, 1).expect(409)
    await advance(code, 'next', 'question', 0).expect(200)
    await advance(code, 'next', 'question', 0).expect(200)
    const { body: second } = await read()
    assert.equal(second.questionNumber, 2)
    assert.equal(second.question.text, questions[1].text)
    await answer(attemptToken, second.question.id, 2).expect(200)
    await advance(code, 'finish', 'question', 1).expect(200)
    const { body: result } = await read()
    assert.equal(result.score, 2)
    assert.equal(result.reason, 'Finished by teacher')
    const { body: results } = await api.get('/api/results/' + quizId).auth(teacher.token, { type: 'bearer' }).expect(200)
    assert.equal(results.finishedCount, 1)
    await api.get('/api/sessions/' + code).expect(404)
  } finally {
    outsider.disconnect()
    student.disconnect()
    await io.close()
    app.set('liveChanged', () => {})
  }
})

test('cancelling a live lobby informs enrolled students without marking them as graded', async () => {
  const { code, quizId } = await createQuiz('live')
  const { body: { attemptToken } } = await startStudent(code, 'Waiting Student').expect(201)
  await advance(code, 'finish', 'lobby', null).expect(200)
  const { body } = await api.get('/api/attempts/me').auth(attemptToken, { type: 'bearer' }).expect(200)
  assert.equal(body.status, 'cancelled')
  assert.equal(body.score, null)
  const results = await api.get('/api/results/' + quizId).auth(teacher.token, { type: 'bearer' }).expect(200)
  assert.equal(results.body.finishedCount, 0)
})

test('teacher evaluation releases one-mark-per-answer grades and per-option feedback', async () => {
  const draftQuestions = [...questions, {
    text: 'What is 7 + 1?', options: ['4', '8', '6', '7'],
  }].map(({ text, options }) => ({ text, options }))
  const { quizId, code } = await createQuiz('exam', false, { gradingMode: 'evaluation', questions: draftQuestions })
  const { body: initial } = await startStudent(code, 'Evaluation Student').expect(201)
  const { body: other } = await startStudent(code, 'Other Student').expect(201)
  const auth = { type: 'bearer' }
  const resultPath = '/api/results/' + quizId
  const grade = (answerKey, token = teacher.token) => api.put(resultPath + '/grades').auth(token, auth).send({ answerKey })
  const submit = (token) => api.post('/api/attempts/submit').auth(token, auth).send({ reason: 'Submitted by student' })
  const studentResult = () => api.get('/api/attempts/me').auth(initial.attemptToken, auth).expect(200)
  const served = draftQuestions.map((question) => initial.questions.find((item) => item.text === question.text))
  const correctIndices = [0, 2, 1]
  const answerKey = served.map((question, i) => ({ questionId: question.id, correctIndex: correctIndices[i] }))

  assert.ok(initial.questions.every((question) => !Object.hasOwn(question, 'correctIndex')))
  await answer(initial.attemptToken, served[0].id, 0).expect(200)
  await answer(initial.attemptToken, served[1].id, 1).expect(200)
  const { body: pending } = await submit(initial.attemptToken).expect(200)
  assert.equal(pending.status, 'submitted')
  assert.equal(pending.score, null)
  assert.equal(pending.grading, null)
  assert.ok(!Object.hasOwn(pending, 'review'))

  const { body: waitingResults } = await api.get(resultPath).auth(teacher.token, auth).expect(200)
  assert.equal(waitingResults.gradedCount, 0)
  assert.ok(waitingResults.analysis.every((question) => question.correctIndex === null))
  const id = waitingResults.attempts.find((attempt) => attempt.name === 'Evaluation Student').id
  const attemptPath = resultPath + '/attempts/' + id
  await api.get(attemptPath).auth(otherTeacher.token, auth).expect(404)
  const { body: draftReview } = await api.get(attemptPath).auth(teacher.token, auth).expect(200)
  assert.ok(draftReview.review.every((question) => question.correctIndex === null))

  await grade(answerKey, otherTeacher.token).expect(404)
  await grade(answerKey, initial.attemptToken).expect(401)
  await grade(answerKey.slice(0, 2)).expect(400)
  await grade([answerKey[0], answerKey[0], answerKey[2]]).expect(400)
  await grade(answerKey).expect(409)
  await api.get('/api/sessions/' + code).expect(200)
  await submit(other.attemptToken).expect(200)
  const { body: published } = await grade(answerKey).expect(200)
  assert.equal(published.gradedCount, 2)
  await api.get('/api/sessions/' + code).expect(404)

  const { body: graded } = await studentResult()
  assert.deepEqual(graded.grading, { correct: 1, wrong: 1, unanswered: 1, percent: 33.33, grade: 'F' })
  assert.equal(graded.score, 1)
  assert.deepEqual(
    graded.review.map(({ id, status }) => [id, status]),
    initial.questions.map(({ id }) => [id, {
      [served[0].id]: 'correct', [served[1].id]: 'wrong', [served[2].id]: 'unanswered',
    }[id]]),
  )
  assert.deepEqual(graded.review[0].options, initial.questions[0].options)
  const { body: report } = await api.get(resultPath).auth(teacher.token, auth).expect(200)
  assert.equal(report.gradedCount, 2)
  assert.deepEqual(report.analysis.map(({ correctCount }) => correctCount), [1, 0, 0])

  await grade(answerKey.map((choice, i) => i === 1 ? { ...choice, correctIndex: 1 } : choice)).expect(200)
  assert.deepEqual((await studentResult()).body.grading, {
    correct: 2, wrong: 0, unanswered: 1, percent: 66.67, grade: 'D',
  })

  const { body: nextSession } = await api.post(`/api/quizzes/${quizId}/session`).auth(teacher.token, auth).expect(201)
  const { body: nextStudent } = await startStudent(nextSession.code, 'Next Student').expect(201)
  assert.equal((await submit(nextStudent.attemptToken).expect(200)).body.score, null)
  assert.equal((await studentResult()).body.score, 2)
})

test('automatic quizzes keep their instant score and can be regraded after a live session closes', async () => {
  const { quizId, code } = await createQuiz('live', false, { questions: [questions[0]] })
  const { body: { attemptToken } } = await startStudent(code, 'Regrade Student').expect(201)
  const auth = { type: 'bearer' }
  const read = () => api.get('/api/attempts/me').auth(attemptToken, auth).expect(200)
  await advance(code, 'start', 'lobby', null).expect(200)
  const { body: current } = await read()
  const questionId = current.question.id
  await answer(attemptToken, questionId, 1).expect(200)
  const grade = () => api.put(`/api/results/${quizId}/grades`).auth(teacher.token, auth)
    .send({ answerKey: [{ questionId, correctIndex: 1 }] })
  await grade().expect(409)
  await advance(code, 'finish', 'question', 0).expect(200)
  const { body: automatic } = await read()
  assert.equal(automatic.score, 0)
  assert.equal(automatic.grading.grade, 'F')
  assert.ok(!Object.hasOwn(automatic, 'review'))
  await grade().expect(200)
  const { body: regraded } = await read()
  assert.equal(regraded.score, 1)
  assert.equal(regraded.grading.grade, 'A')
  assert.equal(regraded.review[0].status, 'correct')
})

test('scheduled quiz enforces its window and roll number across sessions', async () => {
  const now = Date.now()
  const base = { department: 'Computing', classSection: 'Section A' }
  const future = await createQuiz('exam', false, {
    ...base, opensAt: new Date(now + 60000), closesAt: new Date(now + 120000),
  })
  const info = await api.get('/api/sessions/' + future.code).expect(200)
  assert.equal(info.body.department, 'Computing')
  assert.equal(info.body.classSection, 'Section A')
  await startStudent(future.code, 'First Student', 'CS-024').expect(409)
  const closed = await createQuiz('exam', false, {
    opensAt: new Date(now - 120000), closesAt: new Date(now - 60000),
  })
  await startStudent(closed.code, 'First Student', 'CS-024').expect(409)
  const open = await createQuiz('exam', false, {
    opensAt: new Date(now - 60000), closesAt: new Date(now + 60000),
  })
  await startStudent(open.code, 'First Student', ' cs-024 ').expect(201)
  await startStudent(open.code, 'Other Student', 'CS-024').expect(409)
  await startStudent(open.code, 'First Student', 'CS-025').expect(201)
  const next = await api.post(`/api/quizzes/${open.quizId}/session`).auth(teacher.token, { type: 'bearer' }).expect(201)
  await startStudent(next.body.code, 'Other Student', 'CS-024').expect(409)
})


test('private student history and teacher publication work across closed quizzes', async () => {
  const historyCode = randomUUID().replaceAll('-', '')
  const rollNumber = 'HISTORY-01'
  const first = await createQuiz('exam', false, { showResults: false })
  const second = await createQuiz('exam', false, { showResults: false })
  const auth = { type: 'bearer' }
  for (const quiz of [first, second]) {
    const { body: student } = await api.post('/api/attempts/start')
      .send({ code: quiz.code, name: 'History Student', rollNumber, historyCode }).expect(201)
    await api.post('/api/attempts/submit').auth(student.attemptToken, auth).send({ reason: 'Submitted by student' }).expect(200)
    await api.post('/api/quizzes/' + quiz.quizId + '/session/close').auth(teacher.token, auth).expect(200)
  }
  const lookup = (body = {}) => api.post('/api/attempts/history').send({ rollNumber, historyCode, ...body })
  const { body: hidden } = await lookup().expect(200)
  assert.equal(hidden.attempts.length, 2)
  assert.ok(hidden.attempts.every(a => a.resultsHidden && a.score === null && !a.review))
  const { body: wrong } = await lookup({ historyCode: randomUUID().replaceAll('-', '') }).expect(200)
  assert.equal(wrong.attempts.length, 0)
  const { body: other } = await lookup({ rollNumber: 'OTHER-01' }).expect(200)
  assert.equal(other.attempts.length, 0)
  await api.put('/api/results/' + first.quizId + '/visibility').auth(otherTeacher.token, auth).send({ showResults: true }).expect(404)
  await api.put('/api/results/' + first.quizId + '/visibility').auth(teacher.token, auth).send({ showResults: true }).expect(200)
  const { body: published } = await lookup({ code: first.code }).expect(200)
  assert.equal(published.attempts.length, 1)
  assert.equal(published.attempts[0].score, 0)
  assert.ok(published.attempts[0].review.every(a => a.correctIndex === null))
  await api.put('/api/results/' + first.quizId + '/visibility').auth(teacher.token, auth).send({ showResults: false }).expect(200)
  const { body: again } = await lookup({ code: first.code }).expect(200)
  assert.equal(again.attempts[0].score, null)
})




test('publishing results is blocked until every session is closed and every submission is graded', async () => {
  const auth = { type: 'bearer' }
  const historyCode = randomUUID().replaceAll('-', '')
  const rollNumber = 'PUBLISH-01'
  const quiz = await createQuiz('exam', false, { showResults: false })
  const { body: student } = await api.post('/api/attempts/start').send({
    code: quiz.code, name: 'Publish Student', rollNumber, historyCode,
  }).expect(201)
  await api.post('/api/attempts/submit').auth(student.attemptToken, auth)
    .send({ reason: 'Submitted by student' }).expect(200)

  const visibility = () => api.put('/api/results/' + quiz.quizId + '/visibility')
    .auth(teacher.token, auth).send({ showResults: true })
  await visibility().expect(409)
  const { body: openReport } = await api.get('/api/results/' + quiz.quizId).auth(teacher.token, auth).expect(200)
  assert.equal(openReport.publication.canPublish, false)
  assert.equal(openReport.publication.openSessionCount, 1)

  await api.post('/api/quizzes/' + quiz.quizId + '/session/close').auth(teacher.token, auth).expect(200)
  const { body: readyReport } = await api.get('/api/results/' + quiz.quizId).auth(teacher.token, auth).expect(200)
  assert.equal(readyReport.publication.canPublish, true)
  assert.deepEqual(readyReport.publication.blockers, [])

  const { body: released } = await visibility().expect(200)
  assert.equal(released.showResults, true)
  assert.equal(released.publishedCount, 1)
  const { body: studentResult } = await api.get('/api/attempts/me').auth(student.attemptToken, auth).expect(200)
  assert.equal(studentResult.resultsHidden, false)
  assert.ok(studentResult.grading)
  assert.ok(studentResult.review)
  const { body: history } = await api.post('/api/attempts/history').send({ rollNumber, historyCode }).expect(200)
  assert.equal(history.attempts[0].score, 0)

  await api.put('/api/results/' + quiz.quizId + '/visibility').auth(teacher.token, auth)
    .send({ showResults: false }).expect(200)
  const { body: hiddenAgain } = await api.get('/api/attempts/me').auth(student.attemptToken, auth).expect(200)
  assert.equal(hiddenAgain.resultsHidden, true)
  assert.equal(hiddenAgain.score, null)
})

test('teachers can archive, restore, duplicate and safely edit historical assessments', async () => {
  const auth = { type: 'bearer' }
  const original = await createQuiz('exam', false)
  const student = await startStudent(original.code, 'Archive History Student', 'ARCH-01').expect(201)
  await api.post('/api/attempts/submit').auth(student.body.attemptToken, auth)
    .send({ reason: 'Submitted by student' }).expect(200)

  await api.patch('/api/quizzes/' + original.quizId).auth(otherTeacher.token, auth)
    .send({ title: 'Unauthorized rename' }).expect(404)
  await api.patch('/api/quizzes/' + original.quizId).auth(teacher.token, auth)
    .send({ title: 'Historical semester test', department: 'Computing', classSection: 'Section B', opensAt: null, closesAt: null })
    .expect(200)
  const { body: updated } = await api.get('/api/quizzes/' + original.quizId).auth(teacher.token, auth).expect(200)
  assert.equal(updated.quiz.title, 'Historical semester test')
  assert.equal(updated.quiz.canEdit, false)

  const { body: duplicate } = await api.post('/api/quizzes/' + original.quizId + '/duplicate')
    .auth(teacher.token, auth).expect(201)
  const { body: copy } = await api.get('/api/quizzes/' + duplicate.quiz.id).auth(teacher.token, auth).expect(200)
  assert.equal(copy.quiz.title, 'Historical semester test (Copy)')
  assert.equal(copy.quiz.canEdit, true)
  assert.equal(copy.quiz.questions.length, questions.length)

  await api.delete('/api/quizzes/' + original.quizId).auth(otherTeacher.token, auth).expect(404)
  await api.delete('/api/quizzes/' + original.quizId).auth(teacher.token, auth).expect(200)
  const { body: activeList } = await api.get('/api/quizzes').auth(teacher.token, auth).expect(200)
  assert.ok(!activeList.quizzes.some(q => q.id === original.quizId))
  const { body: archivedList } = await api.get('/api/quizzes?archived=true').auth(teacher.token, auth).expect(200)
  const archived = archivedList.quizzes.find(q => q.id === original.quizId)
  assert.ok(archived?.archivedAt)
  assert.equal(archived.attemptCount, 1)
  await api.post('/api/quizzes/' + original.quizId + '/session').auth(teacher.token, auth).expect(409)
  await api.get('/api/sessions/' + original.code).expect(404)

  await api.patch('/api/quizzes/' + original.quizId + '/restore').auth(teacher.token, auth).expect(200)
  const { body: restored } = await api.get('/api/quizzes').auth(teacher.token, auth).expect(200)
  assert.ok(restored.quizzes.some(q => q.id === original.quizId))
  await api.post('/api/quizzes/' + original.quizId + '/session').auth(teacher.token, auth).expect(201)

  await api.delete('/api/quizzes/' + duplicate.quiz.id).auth(teacher.token, auth).expect(200)
  await api.delete('/api/quizzes/' + duplicate.quiz.id + '/permanent').auth(teacher.token, auth).expect(200)
  await api.get('/api/quizzes/' + duplicate.quiz.id).auth(teacher.token, auth).expect(404)
  await api.delete('/api/quizzes/' + original.quizId + '/permanent').auth(teacher.token, auth).expect(409)
})

test('teachers can update and delete completed student submissions without touching other teachers records', async () => {
  const auth = { type: 'bearer' }
  const historyCode = randomUUID().replaceAll('-', '')
  const quiz = await createQuiz('exam', false, { showResults: true })
  const student = await api.post('/api/attempts/start').send({
    code: quiz.code, name: 'Original Name', rollNumber: 'OLD-01', historyCode,
  }).expect(201)
  await api.post('/api/attempts/submit').auth(student.body.attemptToken, auth)
    .send({ reason: 'Submitted by student' }).expect(200)
  const history = (rollNumber) => api.post('/api/attempts/history').send({ rollNumber, historyCode })
  assert.equal((await history('OLD-01').expect(200)).body.attempts.length, 1)

  const resultsPath = '/api/results/' + quiz.quizId
  const result = await api.get(resultsPath).auth(teacher.token, auth).expect(200)
  const attemptId = result.body.attempts[0].id
  const attemptPath = resultsPath + '/attempts/' + attemptId

  await api.patch(attemptPath).auth(otherTeacher.token, auth)
    .send({ name: 'Not allowed', rollNumber: 'NO-01' }).expect(404)
  await api.patch(attemptPath).auth(teacher.token, auth)
    .send({ name: 'Corrected Name', rollNumber: 'NEW-01' }).expect(200)
  const { body: changed } = await api.get(resultsPath).auth(teacher.token, auth).expect(200)
  assert.equal(changed.attempts[0].name, 'Corrected Name')
  assert.equal(changed.attempts[0].rollNumber, 'NEW-01')
  assert.equal((await history('OLD-01').expect(200)).body.attempts.length, 0)
  assert.equal((await history('NEW-01').expect(200)).body.attempts.length, 1)

  await api.delete(attemptPath).auth(otherTeacher.token, auth).expect(404)
  await api.delete(attemptPath).auth(teacher.token, auth).expect(200)
  const { body: removed } = await api.get(resultsPath).auth(teacher.token, auth).expect(200)
  assert.equal(removed.attempts.length, 0)
  assert.equal((await history('NEW-01').expect(200)).body.attempts.length, 0)

  const active = await startStudent(quiz.code, 'Active Student', 'ACTIVE-01').expect(201)
  const activeResults = await api.get(resultsPath).auth(teacher.token, auth).expect(200)
  await api.delete(resultsPath + '/attempts/' + activeResults.body.attempts[0].id)
    .auth(teacher.token, auth).expect(409)
  assert.ok(active.body.attemptToken)
})
