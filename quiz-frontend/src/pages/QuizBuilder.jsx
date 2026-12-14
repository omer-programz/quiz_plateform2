import { useEffect, useMemo, useRef, useState } from 'react'
import { useNavigate, Link, useParams, useLocation } from 'react-router-dom'
import { api, clearLogin } from '../api'
import './builder.css'
import QuizoraObject from './QuizoraObject'

function localDateTime(value) {
  if (!value) return ''
  const date = new Date(value)
  return new Date(date.getTime() - date.getTimezoneOffset() * 60000).toISOString().slice(0, 16)
}

const typeNames = { mcq: 'Multiple choice', short: 'Short answer', long: 'Long answer' }

function QuizBuilder({ quizId }) {
  const navigate = useNavigate()
  const { hash } = useLocation()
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
  const [durationMinutes, setDurationMinutes] = useState('')
  const [showResults, setShowResults] = useState(false)
  const [preventPaste, setPreventPaste] = useState(true)
  const [questions, setQuestions] = useState([])
  const [type, setType] = useState('mcq')
  const [text, setText] = useState('')
  const [options, setOptions] = useState(['', '', '', ''])
  const [correct, setCorrect] = useState(0)
  const [marks, setMarks] = useState('1')
  const [questionSeconds, setQuestionSeconds] = useState('60')
  const [maxWords, setMaxWords] = useState('500')
  const [expectedAnswer, setExpectedAnswer] = useState('')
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
      setSeconds(String(quiz.secondsPerQuestion || 60))
      setDurationMinutes(quiz.durationSeconds ? String(Math.round(quiz.durationSeconds / 60)) : '')
      setShowResults(quiz.showResults !== false)
      setPreventPaste(quiz.preventPaste !== false)
      setQuestions(quiz.questions.map((question) => ({
        ...question, type: question.type || 'mcq', marks: question.marks || 1,
        seconds: question.seconds == null ? '' : question.seconds,
        maxWords: question.maxWords || 500, id: ++questionKey.current,
      })))
      setEditable(quiz.canEdit)
      if (!quiz.canEdit) setError('Quizzes can be edited until their first session opens')
    }).catch((failure) => {
      if (controller.signal.aborted) return
      if (failure.status === 401) { clearLogin(); navigate('/teacher/login') }
      else setError(failure.message)
    }).finally(() => { if (!controller.signal.aborted) setLoading(false) })
    return () => controller.abort()
  }, [navigate, quizId])

  useEffect(() => {
    if (loading || !editable || !['#question-text', '#quiz-timing'].includes(hash)) return
    document.getElementById(hash.slice(1))?.scrollIntoView?.({ block: 'center' })
    document.getElementById(hash.slice(1))?.focus?.({ preventScroll: true })
  }, [hash, loading, editable])

  function chooseQuestionType(value) {
    setType(value)
    document.getElementById('question-text')?.scrollIntoView?.({ block: 'center', behavior: 'smooth' })
    document.getElementById('question-text')?.focus?.({ preventScroll: true })
  }

  const totalMarks = useMemo(() => questions.reduce((sum, question) => sum + Number(question.marks || 1), 0), [questions])
  const totalQuestionSeconds = useMemo(() => questions.reduce((sum, question) => sum + Number(question.seconds || seconds || 0), 0), [questions, seconds])
  const writtenCount = questions.filter((question) => question.type !== 'mcq').length

  function changeOption(index, value) {
    setOptions((previous) => previous.map((option, i) => i === index ? value : option))
  }

  function resetQuestion() {
    setEditingId(null)
    setType('mcq')
    setText('')
    setOptions(['', '', '', ''])
    setCorrect(0)
    setMarks('1')
    setQuestionSeconds('60')
    setMaxWords('500')
    setExpectedAnswer('')
    setError('')
  }

  function addQuestion() {
    if (!text.trim()) return setError('Write the question first')
    const questionMarks = Number(marks)
    if (!Number.isInteger(questionMarks) || questionMarks < 1 || questionMarks > 100) return setError('Marks must be between 1 and 100')
    const timed = questionSeconds === '' ? null : Number(questionSeconds)
    if (timed !== null && (!Number.isInteger(timed) || timed < 10 || timed > 3600)) return setError('Question time must be between 10 and 3600 seconds')
    if (type === 'mcq' && options.some((option) => !option.trim())) return setError('Fill all four answer options')
    const newQuestion = {
      id: editingId ?? ++questionKey.current, type, text: text.trim(),
      options: type === 'mcq' ? options.map((option) => option.trim()) : [],
      correct: type === 'mcq' && gradingMode === 'automatic' ? correct : null,
      marks: questionMarks, seconds: timed,
      maxWords: type === 'mcq' ? null : Number(maxWords || 500),
      expectedAnswer: type === 'mcq' ? '' : expectedAnswer.trim(),
    }
    setQuestions((previous) => editingId === null
      ? [...previous, newQuestion]
      : previous.map((question) => question.id === editingId ? newQuestion : question))
    resetQuestion()
  }

  function editQuestion(question) {
    setEditingId(question.id)
    setType(question.type || 'mcq')
    setText(question.text)
    setOptions(question.options?.length ? question.options : ['', '', '', ''])
    setCorrect(question.correct ?? 0)
    setMarks(String(question.marks || 1))
    setQuestionSeconds(question.seconds == null ? '' : String(question.seconds))
    setMaxWords(String(question.maxWords || 500))
    setExpectedAnswer(question.expectedAnswer || '')
    setError('')
    document.getElementById('question-text')?.focus()
  }

  function removeQuestion(id) {
    setQuestions((previous) => previous.filter((question) => question.id !== id))
    if (editingId === id) resetQuestion()
  }

  async function saveQuiz() {
    if (editingId !== null || text.trim()) return setError('Save or cancel your current question changes first')
    if (title.trim().length < 3) return setError('Quiz title must be at least 3 characters')
    const secs = Number(seconds)
    if (!Number.isInteger(secs) || secs < 10 || secs > 600) return setError('Default seconds per question must be between 10 and 600')
    const duration = durationMinutes.trim() ? Number(durationMinutes) * 60 : null
    if (duration !== null && (!Number.isInteger(duration) || duration < 30 || duration > 86400)) return setError('Overall duration must be at least 30 seconds and no more than 24 hours')
    if (!questions.length) return setError('Add at least one question before saving')
    if (gradingMode === 'automatic' && questions.some((question) => question.type === 'mcq' && question.correct === null)) {
      return setError('Choose the correct option for every multiple-choice question')
    }
    const opening = opensAt ? new Date(opensAt) : null
    const closing = closesAt ? new Date(closesAt) : null
    if ((opening || closing) && (!opening || !closing || !(opening < closing))) return setError('Set a valid opening time and a later closing time')

    setError('')
    setSaving(true)
    try {
      await api(quizId ? '/quizzes/' + quizId : '/quizzes', {
        method: quizId ? 'PUT' : 'POST', auth: true,
        body: {
          title: title.trim(), department: department.trim(), classSection: classSection.trim(),
          opensAt: opening?.toISOString() ?? null, closesAt: closing?.toISOString() ?? null,
          mode, gradingMode, antiCheat, secondsPerQuestion: secs,
          durationSeconds: mode === 'exam' ? duration : null, showResults, preventPaste,
          questions: questions.map((question) => ({
            text: question.text, type: question.type, options: question.options,
            correct: gradingMode === 'evaluation' || question.type !== 'mcq' ? null : question.correct,
            marks: Number(question.marks), seconds: question.seconds === '' ? null : Number(question.seconds),
            maxWords: question.maxWords, expectedAnswer: question.expectedAnswer,
          })),
        },
      })
      navigate('/teacher/dashboard')
    } catch (failure) {
      if (failure.status === 401) { clearLogin(); navigate('/teacher/login'); return }
      setError(failure.message)
    } finally { setSaving(false) }
  }

  if (loading || !editable) return (
    <div className="join-card">
      <h1>{quizId ? 'Edit assessment' : 'Create assessment'}</h1>
      <p role="status">{error || 'Loading…'}</p>
      <Link className="link" to="/teacher/dashboard">Back to dashboard</Link>
    </div>
  )

  return (
    <main className="join-card wide builder-card">
      <header className="builder-heading">
        <div>
          <span className="eyebrow">ASSESSMENT STUDIO / {quizId ? 'EDIT' : 'NEW QUIZ'}</span>
          <h1>{quizId ? 'Edit assessment' : 'Create an assessment'}</h1>
          <p>Build a focused quiz with question-level controls and flexible grading.</p>
        </div>
        <span className="builder-step-pill">01 <span> / 03</span></span>
      </header>

      <section className="builder-visual-banner" aria-label="Assessment builder overview">
        <div className="builder-visual-copy">
          <span className="hero-eyebrow">YOUR CREATION WORKSPACE</span>
          <h2>Build a smarter assessment.</h2>
          <p>Bring question formats, individual timing and grading controls together in one clear workflow.</p>
          <div className="builder-visual-tags">{[['mcq', 'MCQ'], ['short', 'Short answer'], ['long', 'Long answer']].map(([value, label]) => <button type="button" key={value} aria-pressed={type === value} onClick={() => chooseQuestionType(value)}>{label}</button>)}</div>
        </div>
        <div className="builder-visual-art"><QuizoraObject kind="clipboard" /></div>
        <div className="builder-visual-side"><strong>One question at a time.</strong><small>Set marks, time limits and marking guidance exactly where you need them.</small></div>
      </section>

      <section className="builder-section">
        <div className="section-heading"><span className="section-number">01</span><div><h2>Assessment details</h2><p>Give your quiz a name and set the class schedule.</p></div></div>
        <label className="field-label" htmlFor="quiz-title">Assessment title</label>
        <input id="quiz-title" className="builder-title-input" type="text" placeholder="e.g. Database Systems — Midterm" maxLength={200} value={title} onChange={(event) => setTitle(event.target.value)} />
        <div className="builder-grid two">
          <label>Department<input maxLength={100} placeholder="Computer Science" value={department} onChange={(event) => setDepartment(event.target.value)} /></label>
          <label>Class / section<input maxLength={100} placeholder="BSCS — 2A" value={classSection} onChange={(event) => setClassSection(event.target.value)} /></label>
          <label>Opens at<input type="datetime-local" value={opensAt} onChange={(event) => setOpensAt(event.target.value)} /></label>
          <label>Closes at<input type="datetime-local" value={closesAt} onChange={(event) => setClosesAt(event.target.value)} /></label>
        </div>
        <p className="hint">Leave schedule fields blank to make the quiz available whenever you open a session.</p>
      </section>

      <section className="builder-section">
        <div className="section-heading"><span className="section-number">02</span><div><h2>Quiz experience</h2><p>Choose how students take the assessment and how their work is graded.</p></div></div>
        <div className="builder-grid two">
          <label>Quiz mode<select value={mode} onChange={(event) => setMode(event.target.value)}><option value="exam">Exam — individual pace</option><option value="live">Live — teacher-led class</option></select></label>
          <label>Grading method<select value={gradingMode} onChange={(event) => setGradingMode(event.target.value)}><option value="automatic">Automatic MCQ grading</option><option value="evaluation">Teacher evaluates MCQs after submission</option></select></label>
          <label>Default question time (seconds)<input id="quiz-timing" type="number" min="10" max="600" value={seconds} onChange={(event) => setSeconds(event.target.value)} /></label>
          <label>Overall exam time (minutes)<input type="number" min="1" max="1440" placeholder="Optional — use question times" value={durationMinutes} onChange={(event) => setDurationMinutes(event.target.value)} /></label>
        </div>
        <p className="hint">The overall duration applies to self-paced exams. Live sessions use the individual question timers.</p>
        <div className="builder-toggle-list">
          <label className="setting-toggle"><input type="checkbox" checked={showResults} onChange={(event) => setShowResults(event.target.checked)} /><span><strong>Show results after attempt</strong><small>Enable automatic visibility when grading is complete, or publish manually from Results.</small></span><i>{showResults ? 'ON' : 'OFF'}</i></label>
          <label className="setting-toggle"><input type="checkbox" checked={preventPaste} onChange={(event) => setPreventPaste(event.target.checked)} /><span><strong>Prevent pasting in written answers</strong><small>Block clipboard paste inside short and long answer fields.</small></span><i>{preventPaste ? 'ON' : 'OFF'}</i></label>
          <label className="setting-toggle"><input type="checkbox" checked={antiCheat} onChange={(event) => setAntiCheat(event.target.checked)} /><span><strong>Exam focus protection</strong><small>Use supported fullscreen and focus-change checks.</small></span><i>{antiCheat ? 'ON' : 'OFF'}</i></label>
        </div>
      </section>

      <section className="builder-section question-builder-section">
        <div className="section-heading"><span className="section-number">03</span><div><h2>Questions</h2><p>Mix multiple-choice, short-answer and long-answer questions.</p></div></div>
        <div className="question-summary">
          <div><strong>{questions.length}</strong><span>Questions</span></div>
          <div><strong>{totalMarks}</strong><span>Total marks</span></div>
          <div><strong>{writtenCount}</strong><span>Written responses</span></div>
          <div><strong>{Math.ceil(totalQuestionSeconds / 60)}m</strong><span>Planned time</span></div>
        </div>

        <div className="question-editor">
          <div className="question-editor-head">
            <div><span className="eyebrow">{editingId === null ? 'ADD CONTENT' : 'EDIT CONTENT'}</span><h3>{editingId === null ? 'New question' : 'Update question'}</h3></div>
            <span className="question-type-chip">{typeNames[type]}</span>
          </div>
          <label className="field-label" htmlFor="question-type">Question type</label>
          <div className="question-type-picker">
            {[['mcq','Multiple choice','list'],['short','Short answer','align-left'],['long','Long answer','file-text']].map(([value,label]) => (
              <button type="button" key={value} className={type === value ? 'type-choice active' : 'type-choice'} onClick={() => setType(value)}>
                <span className="type-choice-icon">{value === 'mcq' ? 'A' : value === 'short' ? 'Aa' : '¶'}</span><strong>{label}</strong><small>{value === 'mcq' ? 'Select one option' : value === 'short' ? 'A few sentences' : 'Detailed response'}</small>
              </button>
            ))}
          </div>
          <label className="field-label" htmlFor="question-text">Question prompt</label>
          <textarea id="question-text" rows="3" maxLength="5000" placeholder="Write a clear question for your students…" value={text} onChange={(event) => setText(event.target.value)} />
          {type === 'mcq' ? (
            <div className="mcq-options-editor">
              <div className="subsection-label"><strong>Answer options</strong><small>Select the correct answer {gradingMode === 'evaluation' ? 'later in Results' : 'using the circle.'}</small></div>
              {options.map((option, index) => (
                <div className="option-edit-row" key={index}>
                  {gradingMode === 'automatic' ? <input type="radio" name="correct-answer" aria-label={'Mark option ' + (index + 1) + ' correct'} checked={correct === index} onChange={() => setCorrect(index)} /> : <span className="option-index">{String.fromCharCode(65 + index)}</span>}
                  <input type="text" aria-label={'Option ' + (index + 1)} placeholder={'Option ' + (index + 1)} value={option} onChange={(event) => changeOption(index, event.target.value)} />
                  {gradingMode === 'automatic' && correct === index && <span className="correct-tag">Correct</span>}
                </div>
              ))}
            </div>
          ) : (
            <div className="builder-grid two written-settings">
              <label>Expected answer / marking guide<textarea rows="3" maxLength="5000" placeholder="Private teacher notes for grading…" value={expectedAnswer} onChange={(event) => setExpectedAnswer(event.target.value)} /></label>
              <label>Maximum word count<input type="number" min="10" max="5000" value={maxWords} onChange={(event) => setMaxWords(event.target.value)} /><small>Students see this limit while answering.</small></label>
            </div>
          )}
          <div className="builder-grid three question-meta">
            <label>Marks<input type="number" min="1" max="100" value={marks} onChange={(event) => setMarks(event.target.value)} /></label>
            <label>Time limit (seconds)<input type="number" min="10" max="3600" placeholder="No separate timer" value={questionSeconds} onChange={(event) => setQuestionSeconds(event.target.value)} /></label>
            <div className="question-meta-note"><strong>Individual timer</strong><small>Starts when a student reaches this question.</small></div>
          </div>
          <div className="toolbar question-editor-actions">
            <button type="button" onClick={addQuestion}>{editingId === null ? '+ Add question to quiz' : 'Save question changes'}</button>
            {editingId !== null && <button type="button" className="secondary" onClick={resetQuestion}>Cancel edit</button>}
          </div>
        </div>

        <div className="question-list-head"><h3>Question list</h3><span>{questions.length} added</span></div>
        {questions.length === 0 ? (
          <div className="empty-questions"><span>＋</span><strong>Your quiz is ready for its first question</strong><small>Add an MCQ, short answer or long answer above.</small></div>
        ) : questions.map((question, index) => (
          <article className="q-item question-list-item" key={question.id}>
            <div className="question-list-number">{String(index + 1).padStart(2, '0')}</div>
            <div className="question-list-copy">
              <div className="question-list-tags"><span>{typeNames[question.type]}</span><span>{question.marks} marks</span><span>{question.seconds ? question.seconds + ' sec' : 'No question timer'}</span></div>
              <strong>{question.text}</strong>
              {question.type === 'mcq' && <small>{question.options.length} options · {question.correct == null ? 'Answer key set later' : 'Correct answer selected'}</small>}
              {question.type !== 'mcq' && <small>{question.maxWords || 500} word limit · Teacher graded</small>}
            </div>
            <div className="q-actions"><button type="button" className="small secondary" onClick={() => editQuestion(question)}>Edit</button><button type="button" className="small remove" onClick={() => removeQuestion(question.id)}>Remove</button></div>
          </article>
        ))}
      </section>

      {error && <p className="error" role="alert">{error}</p>}
      <footer className="builder-footer">
        <Link className="link" to="/teacher/dashboard">Cancel</Link>
        <button type="button" onClick={saveQuiz} disabled={saving}>{saving ? 'Saving assessment…' : quizId ? 'Save changes' : 'Save assessment'}</button>
      </footer>
    </main>
  )
}

export default function QuizBuilderRoute() {
  const { quizId } = useParams()
  return <QuizBuilder key={quizId || 'new'} quizId={quizId} />
}
