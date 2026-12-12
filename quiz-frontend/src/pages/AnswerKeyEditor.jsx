import { useMemo, useState } from 'react'
import { api } from '../api'

export default function AnswerKeyEditor({ quiz, questions, onCancel, onPublished }) {
  const mcqQuestions = useMemo(() => questions.filter((question) => (question.type || 'mcq') === 'mcq'), [questions])
  const [choices, setChoices] = useState(() => Object.fromEntries(
    mcqQuestions.map(({ id, correctIndex }) => [id, correctIndex]),
  ))
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')

  async function publish(event) {
    event.preventDefault()
    setSaving(true)
    setError('')
    try {
      const answerKey = mcqQuestions.map(({ id }) => ({ questionId: id, correctIndex: choices[id] }))
      const { gradedCount } = await api('/results/' + quiz.id + '/grades', {
        method: 'PUT', auth: true, body: { answerKey },
      })
      onPublished(gradedCount)
    } catch (failure) {
      setError(failure.message)
    } finally { setSaving(false) }
  }

  return (
    <form className="answer-key" onSubmit={publish}>
      <h3>Multiple-choice answer key</h3>
      <p>Set the correct option for each MCQ. Written responses are marked separately for each student.</p>
      <p>{quiz.mode === 'exam'
        ? 'Wait for all students to submit. Publishing closes the current join code.'
        : 'Finish the live session before publishing.'}</p>
      {mcqQuestions.length === 0 ? (
        <p className="grade-status">This assessment has no multiple-choice questions. Use the written-response grader below each student’s submission.</p>
      ) : mcqQuestions.map((question, position) => (
        <fieldset key={question.id} disabled={saving}>
          <legend>{position + 1}. {question.text} <small>({question.marks || 1} marks)</small></legend>
          {(question.options || []).map((option, index) => (
            <label className="key-option" key={index}>
              <input type="radio" name={'correct-' + question.id}
                checked={choices[question.id] === index}
                onChange={() => setChoices((current) => ({ ...current, [question.id]: index }))}
                required />
              <span>{String.fromCharCode(65 + index)}. {option}</span>
            </label>
          ))}
        </fieldset>
      ))}
      {error && <p className="error" role="alert">{error}</p>}
      <div className="toolbar">
        <button className="small" type="submit" disabled={saving}>{saving ? 'Publishing…' : 'Publish MCQ grades'}</button>
        <button className="small secondary" type="button" onClick={onCancel} disabled={saving}>Cancel</button>
      </div>
    </form>
  )
}
