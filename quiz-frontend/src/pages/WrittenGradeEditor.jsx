import { useEffect, useMemo, useState } from 'react'
import { api } from '../api'

export default function WrittenGradeEditor({ quizId, attempt, onSaved }) {
  const questions = useMemo(() => (attempt.review || []).filter((question) => question.type !== 'mcq'), [attempt.review])
  const [grades, setGrades] = useState({})
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const [message, setMessage] = useState('')

  useEffect(() => {
    setGrades(Object.fromEntries(questions.map((question) => [question.id, {
      marksAwarded: question.marksAwarded ?? 0, feedback: question.feedback || '',
    }])))
    setMessage('')
  }, [attempt.id, questions])

  if (!questions.length) return null

  function update(id, field, value) {
    setGrades((current) => ({ ...current, [id]: { ...current[id], [field]: value } }))
  }

  async function save(event) {
    event.preventDefault()
    setSaving(true); setError(''); setMessage('')
    try {
      const payload = questions.map((question) => ({
        questionId: question.id,
        marksAwarded: Number(grades[question.id]?.marksAwarded ?? 0),
        feedback: grades[question.id]?.feedback || '',
      }))
      const result = await api(`/results/${quizId}/attempts/${attempt.id}/grade`, {
        method: 'PUT', auth: true, body: { grades: payload },
      })
      setMessage(result.graded ? 'Written answers graded and result updated.' : 'Marks saved. Complete the MCQ answer key to release the final grade.')
      onSaved?.()
    } catch (failure) { setError(failure.message) }
    finally { setSaving(false) }
  }

  return (
    <form className="written-grade-editor" onSubmit={save}>
      <div className="section-heading"><span className="section-number">G</span><div><h3>Grade written responses</h3><p>Grade answered written responses. Blank responses automatically receive zero marks.</p></div></div>
      {questions.map((question, index) => {
        const unanswered = question.status === 'unanswered'
        return (
        <fieldset className="written-grade-card" key={question.id} disabled={saving || unanswered}>
          <legend>{index + 1}. {question.text}</legend>
          <div className="student-response">{question.answerText || 'No response submitted.'}</div>
          {unanswered && <p className="grade-status">Automatically scored: 0 / {question.marks} marks. No response was submitted.</p>}
          {question.expectedAnswer && <div className="grading-guide"><strong>Teacher marking guide</strong><p>{question.expectedAnswer}</p></div>}
          <div className="written-grade-controls">
            <label>Marks awarded (out of {question.marks})<input type="number" min="0" max={question.marks} step="1"
              value={grades[question.id]?.marksAwarded ?? 0}
              onChange={(event) => update(question.id, 'marksAwarded', event.target.value)} /></label>
            <label>Feedback (optional)<textarea rows="2" maxLength="2000" value={grades[question.id]?.feedback ?? ''}
              placeholder="Add helpful feedback for the student…"
              onChange={(event) => update(question.id, 'feedback', event.target.value)} /></label>
          </div>
        </fieldset>
        )
      })}
      {error && <p className="error" role="alert">{error}</p>}
      {message && <p className="grade-status" role="status">{message}</p>}
      <button type="submit" disabled={saving}>{saving ? 'Saving grades…' : 'Save written grades'}</button>
    </form>
  )
}
