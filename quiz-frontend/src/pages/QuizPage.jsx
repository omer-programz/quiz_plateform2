import { useState, useEffect, useRef, useCallback } from 'react'
import { useParams, useLocation, Navigate, Link } from 'react-router-dom'
import { api } from '../api'

import { fullscreenSupported, leaveFullscreen, useAntiCheat } from '../hooks/useAntiCheat'
import LiveAttempt from './LiveAttempt'
import AttemptResult from './AttemptResult'

function QuizPage() {
  const { code } = useParams()
  const location = useLocation()
  const name = location.state?.name
  const storageKey = 'attempt-' + code

  const [phase, setPhase] = useState('loading')
  const [info, setInfo] = useState(null)
  const [quiz, setQuiz] = useState(null)
  const [live, setLive] = useState(null)
  const [answers, setAnswers] = useState({})
  const [result, setResult] = useState(null)
  const [current, setCurrent] = useState(0)
  const [secondsLeft, setSecondsLeft] = useState(0)
  const [message, setMessage] = useState('')
  const [busy, setBusy] = useState(false)
  const [savingAnswer, setSavingAnswer] = useState(false)

  const tokenRef = useRef(null)
  const offsetRef = useRef(0)
  const endsAtRef = useRef(0)
  const doneRef = useRef(false)
  const queueRef = useRef(Promise.resolve())

  function beginQuiz(data) {
    offsetRef.current = data.serverNow - Date.now()
    endsAtRef.current = new Date(data.endsAt).getTime()
    doneRef.current = false
    setQuiz({
      title: data.quizTitle,
      antiCheat: data.antiCheat,
      questions: data.questions,
    })
    setAnswers(data.answers || {})
    setCurrent(0)
    setSecondsLeft(
      Math.max(0, Math.ceil((endsAtRef.current - (Date.now() + offsetRef.current)) / 1000))
    )
    setPhase('quiz')
  }

  // Page khulte hi: purana attempt hai ya naya join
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
            setResult(me)
            setPhase('result')
            return
          }
          // Reload karne se fullscreen khatam hota hai, is liye anti-cheat mein submit
          if (me.antiCheat && me.status === 'in-progress') {
            const done = await api('/attempts/submit', {
              method: 'POST',
              token: saved,
              body: { reason: 'Page reloaded' },
            })
            if (cancelled) return
            setResult(done)
            setPhase('result')
            return
          }
          if (me.mode === 'live') {
            setLive({ ...me, attemptToken: saved })
            setPhase('live')
          } else {
            beginQuiz(me)
          }
          return
        }

        const data = await api('/sessions/' + code)
        if (cancelled) return
        setInfo(data)
        setPhase('lobby')
      } catch (err) {
        if (cancelled) return
        if (saved && (err.status === 401 || err.status === 404)) {
          sessionStorage.removeItem(storageKey)
        }
        setMessage(err.message)
        setPhase('error')
      }
    }

    init()
    return () => {
      cancelled = true
    }
  }, [code, storageKey])

  const submitQuiz = useCallback(async (reason) => {
    if (doneRef.current) return
    doneRef.current = true
    setBusy(true)
    try {
      if (reason !== 'Page reloaded') await queueRef.current
      const done = await api('/attempts/submit', {
        method: 'POST',
        token: tokenRef.current,
        body: { reason },
        keepalive: true,
      })
      setResult(done)
      setPhase('result')
    } catch (err) {
      doneRef.current = false
      setMessage(err.message)
    } finally {
      setBusy(false)
    }
  }, [])

  useEffect(() => {
    if (phase === 'result') leaveFullscreen()
  }, [phase])

  useAntiCheat(phase === 'quiz' && quiz?.antiCheat, submitQuiz)

  // Timer (server ki ghari ke hisab se)
  useEffect(() => {
    if (phase !== 'quiz') return

    function tick() {
      const left = Math.max(
        0,
        Math.ceil((endsAtRef.current - (Date.now() + offsetRef.current)) / 1000)
      )
      setSecondsLeft(left)
      if (left <= 0) submitQuiz('Time is up')
    }

    tick()
    const id = setInterval(tick, 1000)
    return () => clearInterval(id)
  }, [phase, submitQuiz])

  async function handleStart() {
    setMessage('')
    setBusy(true)

    if (info.antiCheat && fullscreenSupported()) {
      try {
        await document.documentElement.requestFullscreen()
      } catch {
        setMessage('Fullscreen is required. Please allow it and try again.')
        setBusy(false)
        return
      }
    }

    try {
      const data = await api('/attempts/start', {
        method: 'POST',
        body: { code, name },
      })
      tokenRef.current = data.attemptToken
      sessionStorage.setItem(storageKey, data.attemptToken)
      sessionStorage.setItem(storageKey + '-name', name.toLowerCase())
      if (data.mode === 'live') {
        setLive(data)
        setPhase('live')
      } else {
        beginQuiz(data)
      }
    } catch (err) {
      setMessage(err.message)
      leaveFullscreen()
    } finally {
      setBusy(false)
    }
  }

  function selectOption(questionId, optionIndex) {
    if (doneRef.current || savingAnswer) return
    setSavingAnswer(true)
    setMessage('')
    queueRef.current = api('/attempts/answer', {
      method: 'PUT',
      token: tokenRef.current,
      body: { questionId, optionIndex },
    })
      .then(() => setAnswers((previous) => ({ ...previous, [questionId]: optionIndex })))
      .catch((err) => setMessage('Could not save your answer: ' + err.message))
      .finally(() => setSavingAnswer(false))
  }

  if (phase === 'loading') {
    return (
      <div className="join-card">
        <h1>Loading...</h1>
      </div>
    )
  }

  if (phase === 'error') {
    return (
      <div className="join-card">
        <h1>Oops</h1>
        <p className="error">{message}</p>
        <Link className="link" to="/">Go to home</Link>
      </div>
    )
  }

  if (phase === 'result') return <AttemptResult key={code} result={result} token={sessionStorage.getItem(storageKey)} />
  if (phase === 'live') return <LiveAttempt code={code} token={live.attemptToken} initialState={live} />

  if (phase === 'lobby') {
    if (!name) return <Navigate to="/" />
    const duration = info.questionCount * info.secondsPerQuestion
    let timeLabel = `${duration}s total`
    if (duration >= 60) {
      const remainder = duration % 60
      timeLabel = `${Math.floor(duration / 60)}m ${remainder ? `${remainder}s ` : ''}total`
    }
    return (
      <div className="join-card">
        <h1>Welcome, {name}!</h1>
        <p>
          {info.quizTitle} · {info.questionCount} questions
          {info.mode === 'exam' ? ` · ${timeLabel}` : ` · ${info.secondsPerQuestion}s per question`}
        </p>
        <ul className="rules">
          {info.mode === 'live'
            ? <li>The teacher starts the quiz and advances the class together. Answer options are shuffled for each student.</li>
            : <li>Questions and options are in random order for every student.</li>}
          {info.antiCheat ? (
            <>
              <li>The quiz uses fullscreen when your browser supports it.</li>
              <li>
                Changing tab or window, minimizing, resizing, reloading or leaving
                fullscreen will submit your quiz automatically.
              </li>
            </>
          ) : (
            <li>Anti-cheat is off for this quiz.</li>
          )}
        </ul>
        {message && <p className="error">{message}</p>}
        <button onClick={handleStart} disabled={busy}>
          {busy ? 'Starting...' : info.mode === 'live' ? 'Enter Waiting Room' : 'Start Quiz'}
        </button>
      </div>
    )
  }

  // Quiz screen
  const q = quiz.questions[current]
  const selected = answers[q.id]
  const isLast = current === quiz.questions.length - 1
  const mm = String(Math.floor(secondsLeft / 60)).padStart(2, '0')
  const ss = String(secondsLeft % 60).padStart(2, '0')

  return (
    <div className="join-card wide">
      <div className="quiz-top">
        <span>
          Question {current + 1} of {quiz.questions.length}
        </span>
        <span className={secondsLeft <= 30 ? 'timer low' : 'timer'}>
          Time left: {mm}:{ss}
        </span>
      </div>

      <progress className="quiz-progress" aria-label="Question progress" value={current + 1} max={quiz.questions.length} />
      <h2 key={q.id} className="question">{q.text}</h2>

      {q.options.map((opt, index) => (
        <button
          key={opt.index}
          className={selected === opt.index ? 'option selected' : 'option'}
          aria-pressed={selected === opt.index}
          disabled={busy || savingAnswer}
          onClick={() => selectOption(q.id, opt.index)}
        >
          <span className="option-letter" aria-hidden="true">{String.fromCharCode(65 + index)}</span>
          <span className="option-copy">{opt.text}</span>
        </button>
      ))}

      {message && <p className="error">{message}</p>}

      <div className="quiz-nav">
        <button
          className="secondary"
          disabled={current === 0}
          onClick={() => setCurrent(current - 1)}
        >
          Previous
        </button>
        {isLast ? (
          <button disabled={busy} onClick={() => submitQuiz('Submitted by student')}>
            {busy ? 'Submitting...' : 'Submit Quiz'}
          </button>
        ) : (
          <button onClick={() => setCurrent(current + 1)}>Next</button>
        )}
      </div>
    </div>
  )
}

export default QuizPage