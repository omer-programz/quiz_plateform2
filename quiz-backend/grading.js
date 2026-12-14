export function hasAnswer(answer) {
  return answer != null && !(typeof answer === 'string' && !answer.trim())
}

export function scoreAttempt(attempt, quiz) {
  return quiz.questions.reduce((sum, question) => {
    const answer = attempt.answers?.[question.id]
    if ((question.type || 'mcq') === 'mcq') {
      return sum + (Number.isInteger(question.correctIndex) && answer === question.correctIndex ? (question.marks || 1) : 0)
    }
    if (!hasAnswer(answer)) return sum
    const awarded = Number(attempt.grades?.[question.id]?.marksAwarded ?? attempt.grades?.[question.id])
    return sum + (Number.isFinite(awarded) ? Math.max(0, Math.min(question.marks || 1, awarded)) : 0)
  }, 0)
}

export function gradeSummary(attempt, quiz) {
  if (attempt.status !== 'submitted') return null
  const written = quiz.questions.filter((question) => (question.type || 'mcq') !== 'mcq')
  if (written.some((question) =>
    hasAnswer(attempt.answers?.[question.id]) && !Object.hasOwn(attempt.grades || {}, String(question.id))
  )) return null
  if (quiz.gradingMode === 'evaluation') {
    if (!attempt.gradePublishedAt || quiz.questions.some((question) => (question.type || 'mcq') === 'mcq' && !Number.isInteger(question.correctIndex))) return null
  }
  const unanswered = attempt.order.filter(({ id }) => {
    const answer = attempt.answers?.[id]
    return answer == null || (typeof answer === 'string' && !answer.trim())
  }).length
  const totalMarks = quiz.questions.reduce((sum, question) => sum + (question.marks || 1), 0)
  const score = scoreAttempt(attempt, quiz)
  const percent = totalMarks ? (score * 100) / totalMarks : 0
  const grade = [[90, 'A'], [80, 'B'], [70, 'C'], [60, 'D'], [0, 'F']].find(([minimum]) => percent >= minimum)[1]
  const wrong = quiz.questions.filter((question) => {
    const answer = attempt.answers?.[question.id]
    if (answer == null || (typeof answer === 'string' && !answer.trim())) return false
    if ((question.type || 'mcq') === 'mcq') return answer !== question.correctIndex
    const awarded = Number(attempt.grades?.[question.id]?.marksAwarded ?? attempt.grades?.[question.id] ?? 0)
    return awarded === 0
  }).length
  return {
    correct: score,
    wrong,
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
    const answer = attempt.answers?.[id] ?? null
    const isMcq = (question.type || 'mcq') === 'mcq'
    const selectedIndex = isMcq && Number.isInteger(answer) ? answer : null
    const correctIndex = graded && isMcq ? question.correctIndex : null
    const optionsInAttemptOrder = isMcq ? (options || []).map((index) => ({ index, text: question.options[index] })) : []
    const grade = attempt.grades?.[id]
    const answered = hasAnswer(answer)
    let status = 'unanswered'
    if (answered) {
      status = isMcq ? (graded ? (selectedIndex === correctIndex ? 'correct' : 'wrong') : 'selected') : (grade ? 'graded' : 'submitted')
    }
    return {
      id, text: question.text, type: question.type || 'mcq', marks: question.marks || 1,
      options: optionsInAttemptOrder, selectedIndex, correctIndex, status,
      answerText: isMcq ? null : answer,
      marksAwarded: grade?.marksAwarded ?? grade ?? (!isMcq && !answered ? 0 : null),
      feedback: grade?.feedback ?? (!isMcq && !answered ? 'No response submitted. 0 marks awarded.' : ''),
    }
  })
}
