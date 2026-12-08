import { useEffect, useRef, useState } from 'react'
import { useNavigate, Link, useParams } from 'react-router-dom'
import { api, clearLogin } from '../api'
import './builder.css'

function localDateTime(value) {
  if (!value) return ''
  const date = new Date(value)
  return new Date(date.getTime() - date.getTimezoneOffset() * 60000).toISOString().slice(0, 16)
}

function QuizBuilder({ quizId }) {
  const navigate = useNavigate()
  const questionKey = useRef(0)
  const [title, setTitle] = useState('')
  const [department, setDepartment] = useState('')
  const [classSection, setClassSection] = useState('')
  const [opensAt, setOpensAt] = useState('')
  const [closesAt, setClosesAt] = useState('')
  const [mode, setMode] = useState('exam')
  const [gradingMode, setGradingMode] = useState('automatic')
  const [antiCheat, setAntiCheat] = useState(true)
  const [seconds, setSeconds] = useState('60')
  const [questions, setQuestions] = useState([])
  const [text, setText] = useState('')
  const [options, setOptions] = useState(['', '', '', ''])
  const [correct, setCorrect] = useState(0)
  const [error, setError] = useState('')
  const [saving, setSaving] = useState(false)
  const [loading, setLoading] = useState(Boolean(quizId))
  const [editable, setEditable] = useState(!quizId)
  const [editingId, setEditingId] = useState(null)

  useEffect(() => {
    if (!quizId) return
    const controller = new AbortController()
    api('/quizzes/' + quizId, { auth: true, signal: controller.signal }).then(({ quiz }) => {
      if (controller.signal.aborted) return
      setTitle(quiz.title)
      setDepartment(quiz.department || '')
      setClassSection(quiz.classSection || '')
      setOpensAt(localDateTime(quiz.opensAt))
      setClosesAt(localDateTime(quiz.closesAt))
      setMode(quiz.mode)
      setGradingMode(quiz.gradingMode)
      setAntiCheat(quiz.antiCheat)
      setSeconds(String(quiz.secondsPerQuestion))
      setQuestions(quiz.questions.map((question) => ({ ...question, id: ++questionKey.current })))
      setEditable(quiz.canEdit)
      if (!quiz.canEdit) setError('Quizzes can be edited until their first session opens')
    }).catch((failure) => {
      if (controller.signal.aborted) return
      if (failure.status === 401) {
        clearLogin()
        navigate('/teacher/login')
      } else {
        setError(failure.message)
      }
    }).finally(() => { if (!controller.signal.aborted) setLoading(false) })
    return () => controller.abort()
  }, [navigate, quizId])

  function changeOption(index, value) {
    const copy = [...options]
    copy[index] = value
    setOptions(copy)
  }

  function addQuestion() {
    if (text.trim() === '') {
      setError('Write the question first')
      return
    }
    if (options.some((o) => o.trim() === '')) {
      setError('Fill all 4 options')
      return
    }
    if (gradingMode === 'automatic' && correct === null) {
      setError('Choose the correct option')
      return
    }
    const newQuestion = {
      id: editingId ?? ++questionKey.current,
      text: text.trim(),
      options: options.map((o) => o.trim()),
      correct: gradingMode === 'evaluation' ? null : correct,
    }
    setQuestions((previous) => editingId === null
      ? [...previous, newQuestion]
      : previous.map((question) => question.id === editingId ? newQuestion : question))
    resetQuestion()
  }

  function resetQuestion() {
    setEditingId(null)
    setText('')
    setOptions(['', '', '', ''])
    setCorrect(0)
    setError('')
  }

  function editQuestion(question) {
    setEditingId(question.id)
    setText(question.text)
    setOptions(question.options)
    setCorrect(question.correct)
    setError('')
    document.getElementById('question-text')?.focus()
  }

  function removeQuestion(id) {
    setQuestions((previous) => previous.filter((question) => question.id !== id))
    if (editingId === id) resetQuestion()
  }

  async function saveQuiz() {
    if (editingId !== null || text.trim() || options.some((option) => option.trim())) {
      setError(editingId !== null ? 'Save or cancel your question changes first' : 'Add the question before saving the quiz')
      return
    }
    if (title.trim().length < 3) {
      setError('Quiz title must be at least 3 letters')
      return
    }
    const secs = Number(seconds)
    if (!Number.isInteger(secs) || secs < 10 || secs > 600) {
      setError('Seconds per question must be between 10 and 600')
      return
    }
    if (questions.length === 0) {
      setError('Add at least one question (press + Add Question first)')
      return
    }

    if (gradingMode === 'automatic' && questions.some((question) => question.correct === null)) {
      setError('Choose a correct option for each question before saving')
      return
    }

    const opening = opensAt ? new Date(opensAt) : null
    const closing = closesAt ? new Date(closesAt) : null
    if ((opening || closing) && (!opening || !closing || !(opening < closing))) {
      setError('Set a valid opening time and a later closing time')
      return
    }
    setError('')
    setSaving(true)
    try {
      await api(quizId ? '/quizzes/' + quizId : '/quizzes', {
        method: quizId ? 'PUT' : 'POST',
        auth: true,
        body: {
          title: title.trim(),
          department: department.trim(),
          classSection: classSection.trim(),
          opensAt: opening?.toISOString() ?? null,
          closesAt: closing?.toISOString() ?? null,
          mode: mode,
          gradingMode,
          antiCheat: antiCheat,
          secondsPerQuestion: secs,
          questions: questions.map((q) => ({
            text: q.text,
            options: q.options,
            correct: gradingMode === 'evaluation' ? null : q.correct,
          })),
        },
      })
      navigate('/teacher/dashboard')
    } catch (err) {
      if (err.status === 401) {
        clearLogin()
        navigate('/teacher/login')
        return
      }
      setError(err.message)
    } finally {
      setSaving(false)
    }
  }

  if (loading || !editable) {
    return (
      <div className="join-card">
        <h1>Edit Quiz</h1>
        <p role="status">{error || 'Loading…'}</p>
        <Link className="link" to="/teacher/dashboard">Back to dashboard</Link>
      </div>
    )
  }

  return (
    <div className="join-card wide">
      <h1>{quizId ? 'Edit Quiz' : 'Create Quiz'}</h1>

      <input
        type="text"
        placeholder="Quiz title"
        maxLength={200}
        value={title}
        onChange={(e) => setTitle(e.target.value)}
      />

      <fieldset className="quiz-settings">
        <legend>Class and schedule</legend>
        <div className="quiz-settings-fields">
          <label>Department<input maxLength={100} value={department} onChange={(event) => setDepartment(event.target.value)} /></label>
          <label>Class section<input maxLength={100} value={classSection} onChange={(event) => setClassSection(event.target.value)} /></label>
          <label>Opens at<input type="datetime-local" value={opensAt} onChange={(event) => setOpensAt(event.target.value)} /></label>
          <label>Closes at<input type="datetime-local" value={closesAt} onChange={(event) => setClosesAt(event.target.value)} /></label>
        </div>
        <p className="hint">Times use your device’s time zone. Leave both times blank to run without a schedule.</p>
      </fieldset>

      <label className="field-label" htmlFor="quiz-mode">Quiz mode</label>
      <select id="quiz-mode" value={mode} onChange={(e) => setMode(e.target.value)}>
        <option value="exam">Exam (each student attempts at own speed)</option>
        <option value="live">Live (whole class together)</option>
      </select>

      <label className="field-label" htmlFor="grading-mode">Grading</label>
      <select id="grading-mode" value={gradingMode} onChange={(event) => setGradingMode(event.target.value)}>
        <option value="automatic">Automatic</option>
        <option value="evaluation">Grade after submissions</option>
      </select>

      <label className="field-label">Seconds per question</label>
      <input
        type="number"
        min="10"
        max="600"
        value={seconds}
        onChange={(e) => setSeconds(e.target.value)}
      />

      <label className="check-row">
        <input
          type="checkbox"
          checked={antiCheat}
          onChange={(e) => setAntiCheat(e.target.checked)}
        />
        Anti-cheat on (fullscreen, auto-submit on tab or window change)
      </label>

      <h3>{editingId === null ? 'Add a question' : 'Edit question'}</h3>
      <input
        id="question-text"
        type="text"
        placeholder="Question text"
        value={text}
        onChange={(e) => setText(e.target.value)}
      />

      <p className="hint">
        {gradingMode === 'evaluation'
          ? 'Mark correct options on the Results page after students submit.'
          : 'Select the circle next to the correct answer.'}
      </p>
      {options.map((option, i) => (
        <div className="option-row" key={i}>
          {gradingMode === 'automatic' && (
            <input
              type="radio"
              name="correct"
              aria-label={'Mark option ' + (i + 1) + ' correct'}
              checked={correct === i}
              onChange={() => setCorrect(i)}
            />
          )}
          <input
            type="text"
            placeholder={'Option ' + (i + 1)}
            value={option}
            onChange={(e) => changeOption(i, e.target.value)}
          />
        </div>
      ))}

      <button className="secondary" onClick={addQuestion}>
        {editingId === null ? '+ Add Question' : 'Save Question Changes'}
      </button>
      {editingId !== null && <button className="secondary" onClick={resetQuestion}>Cancel Question Changes</button>}

      <h3>Questions added: {questions.length}</h3>
      {questions.map((q, i) => (
        <div className="q-item" key={q.id}>
          <div>
            <strong>{i + 1}. {q.text}</strong>
            {gradingMode === 'automatic' && (
              <div className="q-answer">{q.correct === null ? 'Choose correct option' : 'Correct: ' + q.options[q.correct]}</div>
            )}
          </div>
          <div className="q-actions">
            <button className="small" onClick={() => editQuestion(q)}>Edit Question</button>
            <button className="small remove" onClick={() => removeQuestion(q.id)}>Remove</button>
          </div>
        </div>
      ))}

      {error && <p className="error">{error}</p>}

      <button onClick={saveQuiz} disabled={saving}>
        {saving ? 'Saving...' : 'Save Quiz'}
      </button>
      <Link className="link" to="/teacher/dashboard">Cancel</Link>
    </div>
  )
}

export default function QuizBuilderRoute() {
  const { quizId } = useParams()
  return <QuizBuilder key={quizId || 'new'} quizId={quizId} />
}