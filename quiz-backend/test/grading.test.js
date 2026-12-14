import assert from 'node:assert/strict'
import { test } from 'node:test'
import { gradeSummary, reviewAnswers, scoreAttempt } from '../grading.js'

const quiz = {
  gradingMode: 'automatic',
  questions: [
    { id: 11, text: 'Select the correct SQL command.', type: 'mcq', options: ['SELECT', 'INSERT', 'UPDATE', 'DELETE'], correctIndex: 0, marks: 2 },
    { id: 12, text: 'Define a primary key.', type: 'short', options: [], marks: 3, maxWords: 80 },
    { id: 13, text: 'Explain normalization.', type: 'long', options: [], marks: 5, maxWords: 500 },
  ],
}
const attempt = {
  status: 'submitted',
  total: 10,
  score: 0,
  order: [{ id: 11, options: [2, 0, 3, 1] }, { id: 12, options: [] }, { id: 13, options: [] }],
  answers: { 11: 0, 12: 'A primary key uniquely identifies each row.', 13: 'Normalization organizes relational data to reduce redundancy.' },
  grades: { 12: { marksAwarded: 2, feedback: 'Good definition.' }, 13: { marksAwarded: 3, feedback: 'Add an example.' } },
}

test('mixed assessment scoring uses each question mark value', () => {
  assert.equal(scoreAttempt(attempt, quiz), 7)
  const summary = gradeSummary(attempt, quiz)
  assert.equal(summary.correct, 7)
  assert.equal(summary.percent, 70)
  assert.equal(summary.grade, 'C')
  assert.equal(summary.unanswered, 0)
})

test('written responses remain pending until every subjective response is graded', () => {
  const ungraded = { ...attempt, grades: { 12: { marksAwarded: 2, feedback: '' } } }
  assert.equal(gradeSummary(ungraded, quiz), null)
})

test('unanswered written questions receive zero and the overall grade remains percentage-based', () => {
  const blank = { ...attempt, answers: { 11: 0 }, grades: {} }
  const summary = gradeSummary(blank, quiz)
  assert.deepEqual(summary, { correct: 2, wrong: 0, unanswered: 2, percent: 20, grade: 'F' })

  const review = reviewAnswers(blank, quiz)
  assert.equal(review[1].status, 'unanswered')
  assert.equal(review[1].marksAwarded, 0)
  assert.match(review[1].feedback, /0 marks awarded/)
  assert.equal(review[2].marksAwarded, 0)

  const weightedQuiz = {
    gradingMode: 'automatic',
    questions: [
      { id: 21, type: 'mcq', correctIndex: 0, marks: 1, options: ['A', 'B', 'C', 'D'] },
      { id: 22, type: 'short', marks: 1 },
      { id: 23, type: 'long', marks: 1 },
    ],
  }
  const oneSkipped = {
    status: 'submitted',
    order: [{ id: 21, options: [0, 1, 2, 3] }, { id: 22, options: [] }, { id: 23, options: [] }],
    answers: { 21: 0, 22: 'A valid response' },
    grades: { 22: { marksAwarded: 1 } },
  }
  assert.deepEqual(gradeSummary(oneSkipped, weightedQuiz), {
    correct: 2, wrong: 0, unanswered: 1, percent: 66.67, grade: 'D',
  })
})

test('answer review returns written responses and teacher marks without exposing expected answers', () => {
  const review = reviewAnswers(attempt, quiz)
  assert.equal(review[0].status, 'correct')
  assert.equal(review[1].answerText, attempt.answers[12])
  assert.equal(review[1].marksAwarded, 2)
  assert.equal(review[1].feedback, 'Good definition.')
  assert.equal(review[2].type, 'long')
  assert.equal(Object.hasOwn(review[1], 'expectedAnswer'), false)
})
