export function scoreAttempt(attempt, quiz) {
  return quiz.questions.filter((question) => (
    Number.isInteger(question.correctIndex) && attempt.answers[question.id] === question.correctIndex
  )).length
}

export function gradeSummary(attempt, quiz) {
  if (attempt.status !== 'submitted') return null
  if (quiz.gradingMode === 'evaluation' && !attempt.gradePublishedAt) return null

  const unanswered = attempt.order.filter(({ id }) => attempt.answers[id] == null).length
  const percent = attempt.total ? (attempt.score * 100) / attempt.total : 0
  const grade = [
    [90, 'A'], [80, 'B'], [70, 'C'], [60, 'D'], [0, 'F'],
  ].find(([minimum]) => percent >= minimum)[1]

  return {
    correct: attempt.score,
    wrong: attempt.total - attempt.score - unanswered,
    unanswered,
    percent: Number(percent.toFixed(2)),
    grade,
  }
}

export function reviewAnswers(attempt, quiz) {
  const graded = gradeSummary(attempt, quiz) !== null
  const questions = new Map(quiz.questions.map((question) => [question.id, question]))

  return attempt.order.map(({ id, options }) => {
    const question = questions.get(id)
    const selectedIndex = attempt.answers[id] ?? null
    const correctIndex = graded ? question.correctIndex : null
    const optionsInAttemptOrder = options.map((index) => ({ index, text: question.options[index] }))
    let status = 'unanswered'
    if (selectedIndex !== null) {
      status = graded ? (selectedIndex === correctIndex ? 'correct' : 'wrong') : 'selected'
    }
    return { id, text: question.text, options: optionsInAttemptOrder, selectedIndex, correctIndex, status }
  })
}
