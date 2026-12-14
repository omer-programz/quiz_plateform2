import { lazy, Suspense, useState, useEffect, useRef, useCallback } from 'react'
import { useParams, useLocation, Navigate, Link } from 'react-router-dom'
import { api } from '../api'
import { fullscreenSupported, leaveFullscreen, useAntiCheat } from '../hooks/useAntiCheat'
const LiveAttempt = lazy(() => import('./LiveAttempt'))
const AttemptResult = lazy(() => import('./AttemptResult'))
import QuizClassDetails from './QuizClassDetails'
import QuizoraObject from './QuizoraObject'

function QuizPage() {
  const { code } = useParams()
  const location = useLocation()
  const { name, rollNumber, historyCode } = location.state || {}
  const storageKey = 'attempt-' + code

  const [phase, setPhase] = useState('loading')
  const [now, setNow] = useState(Date.now)
  const [info, setInfo] = useState(null)
  const [quiz, setQuiz] = useState(null)
  const [live, setLive] = useState(null)
  const [answers, setAnswers] = useState({})
  const [result, setResult] = useState(null)
  const [current, setCurrent] = useState(0)
  const [secondsLeft, setSecondsLeft] = useState(0)
  const [questionSecondsLeft, setQuestionSecondsLeft] = useState(0)
  const [message, setMessage] = useState('')
  const [busy, setBusy] = useState(false)
  const [savingAnswer, setSavingAnswer] = useState(false)

  const tokenRef = useRef(null)
  const offsetRef = useRef(0)
  const endsAtRef = useRef(0)
  const questionEndsAtRef = useRef(0)
  const doneRef = useRef(false)
  const advancingRef = useRef(false)
  const queueRef = useRef(Promise.resolve())
  const textSaveTimer = useRef(null)
  const textSavePending = useRef(null)

  const flushTextSave = useCallback(async () => {
    if (textSaveTimer.current) {
      clearTimeout(textSaveTimer.current)
      textSaveTimer.current = null
    }
    const pending = textSavePending.current
    if (pending) {
      textSavePending.current = null
      queueRef.current = queueRef.current.catch(() => {}).then(() => api('/attempts/answer', {
        method: 'PUT', token: tokenRef.current,
        body: { questionId: pending.questionId, textAnswer: pending.value },
      })).then(() => {}).catch((failure) => {
        setMessage('Could not save your written answer: ' + failure.message)
      }).finally(() => setSavingAnswer(false))
    }
    await queueRef.current
  }, [])

  function beginQuiz(data) {
    offsetRef.current = data.serverNow - Date.now()
    endsAtRef.current = new Date(data.endsAt).getTime()
    questionEndsAtRef.current = data.questionEndsAt ? new Date(data.questionEndsAt).getTime() : 0
    doneRef.current = false
    setQuiz({
      title: data.quizTitle, department: data.department, classSection: data.classSection,
      antiCheat: data.antiCheat, preventPaste: data.preventPaste !== false,
      showResults: data.showResults !== false, durationSeconds: data.durationSeconds,
      timedQuestions: data.questions.some((question) => Boolean(question.seconds)),
      questions: data.questions,
    })
    setAnswers(data.answers || {})
    setCurrent(data.currentQuestionPosition || 0)
    setSecondsLeft(Math.max(0, Math.ceil((endsAtRef.current - (Date.now() + offsetRef.current)) / 1000)))
    setQuestionSecondsLeft(questionEndsAtRef.current
      ? Math.max(0, Math.ceil((questionEndsAtRef.current - (Date.now() + offsetRef.current)) / 1000))
      : 0)
    setPhase('quiz')
  }

  useEffect(() => {
    let cancelled = false
    async function init() {
      const saved = sessionStorage.getItem(storageKey)
      try {
        if (saved) {
          tokenRef.current = saved
          const me = await api('/attempts/me', { token: saved })
          if (cancelled) return
          if (['submitted', 'cancelled'].includes(me.status)) {
            setResult(me); setPhase('result'); return
          }
          if (me.antiCheat && me.status === 'in-progress') {
            const done = await api('/attempts/submit', {
              method: 'POST', token: saved, body: { reason: 'Page reloaded' },
            })
            if (cancelled) return
            setResult(done); setPhase('result'); return
          }
          if (me.mode === 'live') {
            setLive({ ...me, attemptToken: saved }); setPhase('live')
          } else beginQuiz(me)
          return
        }
        const data = await api('/sessions/' + code)
        if (cancelled) return
        offsetRef.current = (data.serverNow ?? Date.now()) - Date.now()
        setNow(Date.now() + offsetRef.current)
        setInfo(data)
        setPhase('lobby')
      } catch (failure) {
        if (cancelled) return
        if (saved && (failure.status === 401 || failure.status === 404)) sessionStorage.removeItem(storageKey)
        setMessage(failure.message); setPhase('error')
      }
    }
    init()
    return () => { cancelled = true }
  }, [code, storageKey])

  const submitQuiz = useCallback(async (reason) => {
    if (doneRef.current) return
    doneRef.current = true
    setBusy(true)
    try {
      if (reason !== 'Page reloaded') await flushTextSave()
      await queueRef.current
      const done = await api('/attempts/submit', {
        method: 'POST', token: tokenRef.current, body: { reason }, keepalive: true,
      })
      setResult(done); setPhase('result')
    } catch (failure) {
      doneRef.current = false
      setMessage(failure.message)
    } finally { setBusy(false) }
  }, [flushTextSave])

  const advanceQuestion = useCallback(async (automatic = false) => {
    if (advancingRef.current || doneRef.current || !quiz) return
    if (current >= quiz.questions.length - 1) {
      await submitQuiz(automatic ? 'Time is up' : 'Submitted by student')
      return
    }
    advancingRef.current = true
    setMessage('')
    try {
      await flushTextSave()
      await queueRef.current
      if (quiz.timedQuestions) {
        const updated = await api('/attempts/next', { method: 'POST', token: tokenRef.current })
        setCurrent(updated.currentQuestionPosition)
        questionEndsAtRef.current = updated.questionEndsAt ? new Date(updated.questionEndsAt).getTime() : 0
        setAnswers(updated.answers || answers)
        setQuestionSecondsLeft(questionEndsAtRef.current
          ? Math.max(0, Math.ceil((questionEndsAtRef.current - (Date.now() + offsetRef.current)) / 1000))
          : 0)
      } else setCurrent((position) => position + 1)
    } catch (failure) {
      setMessage(failure.message)
    } finally { advancingRef.current = false }
  }, [answers, current, flushTextSave, quiz, submitQuiz])

  useEffect(() => {
    if (phase === 'result') leaveFullscreen()
  }, [phase])

  useAntiCheat(phase === 'quiz' && quiz?.antiCheat, submitQuiz)

  useEffect(() => {
    if (phase !== 'quiz') return
    function tick() {
      const nowServer = Date.now() + offsetRef.current
      const totalLeft = Math.max(0, Math.ceil((endsAtRef.current - nowServer) / 1000))
      setSecondsLeft(totalLeft)
      const questionLeft = questionEndsAtRef.current
        ? Math.max(0, Math.ceil((questionEndsAtRef.current - nowServer) / 1000))
        : 0
      setQuestionSecondsLeft(questionLeft)
      if (totalLeft <= 0) submitQuiz('Time is up')
      else if (quiz?.questions[current]?.seconds && questionLeft <= 0) {
        if (current >= quiz.questions.length - 1) submitQuiz('Submitted by student')
        else advanceQuestion(true)
      }
    }
    tick()
    const id = setInterval(tick, 500)
    return () => clearInterval(id)
  }, [phase, quiz, current, submitQuiz, advanceQuestion])

  async function handleStart() {
    setMessage('')
    setBusy(true)
    if (info.antiCheat && fullscreenSupported()) {
      try { await document.documentElement.requestFullscreen() }
      catch {
        setMessage('Fullscreen is required. Please allow it and try again.')
        setBusy(false); return
      }
    }
    try {
      const data = await api('/attempts/start', { method: 'POST', body: { code, name, rollNumber, historyCode } })
      tokenRef.current = data.attemptToken
      sessionStorage.setItem(storageKey, data.attemptToken)
      sessionStorage.setItem(storageKey + '-name', name.toLowerCase())
      sessionStorage.setItem(storageKey + '-roll', rollNumber)
      if (historyCode) sessionStorage.setItem(storageKey + '-history', historyCode)
      if (data.mode === 'live') { setLive(data); setPhase('live') }
      else beginQuiz(data)
    } catch (failure) {
      setMessage(failure.message); leaveFullscreen()
    } finally { setBusy(false) }
  }

  function selectOption(questionId, optionIndex) {
    if (doneRef.current || savingAnswer) return
    setSavingAnswer(true); setMessage('')
    queueRef.current = queueRef.current.catch(() => {}).then(() => api('/attempts/answer', {
      method: 'PUT', token: tokenRef.current, body: { questionId, optionIndex },
    })).then(() => setAnswers((previous) => ({ ...previous, [questionId]: optionIndex })))
      .catch((failure) => setMessage('Could not save your answer: ' + failure.message))
      .finally(() => setSavingAnswer(false))
  }

  function changeWrittenAnswer(questionId, value) {
    const activeQuestion = quiz?.questions[current]
    const words = value.trim() ? value.trim().split(/\s+/).length : 0
    if (activeQuestion?.maxWords && words > activeQuestion.maxWords) {
      setMessage('This response is limited to ' + activeQuestion.maxWords + ' words.')
      return
    }
    setSavingAnswer(true)
    setAnswers((previous) => ({ ...previous, [questionId]: value }))
    textSavePending.current = { questionId, value }
    if (textSaveTimer.current) clearTimeout(textSaveTimer.current)
    textSaveTimer.current = setTimeout(() => { flushTextSave() }, 450)
  }

  useEffect(() => {
    if (phase !== 'lobby' || (!info?.opensAt && !info?.closesAt)) return
    const timer = window.setInterval(() => setNow(Date.now() + offsetRef.current), 1000)
    return () => window.clearInterval(timer)
  }, [phase, info])

  useEffect(() => () => {
    if (textSaveTimer.current) clearTimeout(textSaveTimer.current)
  }, [])

  if (phase === 'loading') return <div className="join-card"><h1>Loading assessment…</h1></div>
  if (phase === 'error') return <div className="join-card"><h1>Assessment unavailable</h1><p className="error">{message}</p><Link className="link" to="/">Go to home</Link><Link className="link" to="/student/results">View my results</Link></div>
  if (phase === 'result') return <Suspense fallback={<div className="join-card" role="status">Loading your result…</div>}><AttemptResult key={code} result={result} token={sessionStorage.getItem(storageKey)} /></Suspense>
  if (phase === 'live') return <Suspense fallback={<div className="join-card" role="status">Connecting to live quiz…</div>}><LiveAttempt code={code} token={live.attemptToken} initialState={live} /></Suspense>

  if (phase === 'lobby') {
    if (!name || !rollNumber) return <Navigate to="/" />
    const beforeOpening = info.opensAt && now < Date.parse(info.opensAt)
    const afterClosing = info.closesAt && now >= Date.parse(info.closesAt)
    const duration = info.durationSeconds || info.plannedDurationSeconds || info.questionCount * info.secondsPerQuestion
    const timeLabel = duration >= 3600 ? Math.floor(duration / 3600) + 'h ' + Math.ceil((duration % 3600) / 60) + 'm' : Math.ceil(duration / 60) + ' min'
    return (
      <div className="join-card student-lobby">
        <span className="eyebrow">ASSESSMENT / READY ROOM</span>
        <h1>You're all set, {name.split(' ')[0]}.</h1>
        <p>{info.quizTitle}</p>
        <QuizClassDetails quiz={info} />
        <div className="student-brief-grid"><div><strong>{info.questionCount}</strong><span>Questions</span></div><div><strong>{info.totalMarks}</strong><span>Total marks</span></div><div><strong>{timeLabel}</strong><span>Duration</span></div></div>
        {info.opensAt && <p className="quiz-window" role="status">{beforeOpening ? 'Scheduled' : afterClosing ? 'Closed' : 'Open'} · {new Date(info.opensAt).toLocaleString()} – {new Date(info.closesAt).toLocaleString()}</p>}
        <ul className="rules">
          {info.mode === 'live' ? <li>Your teacher starts the quiz and advances the class together.</li> : <li>Questions and answer options may appear in a different order for each student.</li>}
          {info.questionTypes?.some((type) => type !== 'mcq') && <li>Written questions are saved automatically as you type.</li>}
          {info.preventPaste && <li>Paste is disabled in written-answer fields.</li>}
          {info.antiCheat ? <li>Fullscreen and focus checks are enabled where your browser supports them.</li> : <li>Focus protection is disabled for this quiz.</li>}
        </ul>
        {historyCode && (
          <section className="history-optional history-code-panel" aria-labelledby="private-results-code-title">
            <strong id="private-results-code-title">Your private results code</strong>
            <p>Quizora generated this code automatically. Save it before starting your assessment.</p>
            <code className="history-code">{historyCode}</code>
            <small>Use this code together with your roll number on My Results to view this and your future submissions.</small>
          </section>
        )}
        {message && <p className="error">{message}</p>}
        <button onClick={handleStart} disabled={busy || beforeOpening || afterClosing}>
          {beforeOpening ? 'Opens soon' : afterClosing ? 'Quiz closed' : busy ? 'Preparing your quiz…' : info.mode === 'live' ? 'Enter waiting room' : 'Start assessment'}
        </button>
      </div>
    )
  }

  const q = quiz.questions[current]
  if (!q) return <div className="join-card"><h1>Assessment complete</h1><button onClick={() => submitQuiz('Submitted by student')}>Submit assessment</button></div>
  const selected = answers[q.id]
  const isLast = current === quiz.questions.length - 1
  const mm = String(Math.floor(secondsLeft / 60)).padStart(2, '0')
  const ss = String(secondsLeft % 60).padStart(2, '0')
  const qmm = String(Math.floor(questionSecondsLeft / 60)).padStart(2, '0')
  const qss = String(questionSecondsLeft % 60).padStart(2, '0')
  const wordCount = typeof selected === 'string' && selected.trim() ? selected.trim().split(/\s+/).length : 0

  return (
    <main className="join-card wide student-exam">
      <header className="student-exam-head"><div><span className="eyebrow">ASSESSMENT IN PROGRESS</span><h1>{quiz.title}</h1><p className="exam-subtitle">Stay focused. Your progress is saved as you go.</p></div><div className="exam-head-aside"><QuizoraObject kind="hourglass" /><span className="student-live-pill"><i/> In progress</span></div></header>
      <div className="quiz-top"><span>Question {current + 1} <span className="muted-inline">of {quiz.questions.length}</span></span><div className="timer-group">{q.seconds && <span className={questionSecondsLeft <= 10 ? 'timer low' : 'timer'}>Question {qmm}:{qss}</span>}<span className={secondsLeft <= 30 ? 'timer low' : 'timer'}>Total {mm}:{ss}</span></div></div>
      <progress className="quiz-progress" aria-label="Question progress" value={current + 1} max={quiz.questions.length} />
      <div className="question-meta-line"><span>{q.type === 'mcq' ? 'MULTIPLE CHOICE' : q.type === 'short' ? 'SHORT ANSWER' : 'LONG ANSWER'}</span><span>{q.marks || 1} marks</span></div>
      <h2 key={q.id} className="question">{q.text}</h2>

      {q.type === 'mcq' ? q.options.map((option, index) => (
        <button key={option.index} className={selected === option.index ? 'option selected' : 'option'}
          aria-pressed={selected === option.index} disabled={busy || savingAnswer}
          onClick={() => selectOption(q.id, option.index)}>
          <span className="option-letter" aria-hidden="true">{String.fromCharCode(65 + index)}</span><span className="option-copy">{option.text}</span>
        </button>
      )) : (
        <div className="written-answer-box">
          <label htmlFor="written-answer">{q.type === 'short' ? 'Your short response' : 'Your detailed response'}</label>
          <textarea id="written-answer" rows={q.type === 'short' ? 4 : 9} maxLength={30000}
            placeholder={q.type === 'short' ? 'Write your answer in a few clear sentences…' : 'Structure your answer with explanations and examples…'}
            value={typeof selected === 'string' ? selected : ''}
            onChange={(event) => changeWrittenAnswer(q.id, event.target.value)}
            onBlur={flushTextSave}
            onBeforeInput={(event) => {
              if (quiz.preventPaste && event.nativeEvent.inputType === 'insertFromPaste') event.preventDefault()
            }}
            onPaste={(event) => { if (quiz.preventPaste) event.preventDefault() }}
            onDrop={(event) => { if (quiz.preventPaste) event.preventDefault() }}
          />
          <div className="written-answer-footer"><span>{wordCount}{q.maxWords ? ' / ' + q.maxWords : ''} words</span><span>{savingAnswer ? 'Saving…' : 'Auto-saved'}</span></div>
          {q.maxWords && wordCount > q.maxWords && <p className="error">Please shorten your response to {q.maxWords} words.</p>}
          {quiz.preventPaste && <small className="paste-note">Clipboard paste is disabled for this response.</small>}
        </div>
      )}

      {message && <p className="error" role="alert">{message}</p>}
      <div className="quiz-nav student-quiz-nav">
        <button className="secondary" disabled={current === 0 || quiz.timedQuestions} onClick={() => setCurrent((position) => Math.max(0, position - 1))}>Previous</button>
        {isLast ? <button disabled={busy || savingAnswer} onClick={() => submitQuiz('Submitted by student')}>{busy ? 'Submitting…' : 'Submit assessment'}</button>
          : <button disabled={busy || savingAnswer} onClick={() => advanceQuestion(false)}>Submit Answer & Next</button>}
      </div>
    </main>
  )
}

export default QuizPage
