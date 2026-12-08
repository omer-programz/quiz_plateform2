import QuizClassDetails from './QuizClassDetails'
import { useCallback, useEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { api } from '../api'
import { useLiveState, useSecondsLeft } from '../hooks/useLiveState'
import { fullscreenSupported, leaveFullscreen, useAntiCheat } from '../hooks/useAntiCheat'
import AttemptResult from './AttemptResult'

export default function LiveAttempt({ code, token, initialState }) {
  const { state, setState, error, refresh } = useLiveState({
    code, token, initialState, path: '/attempts/me', role: 'student',
  })
  const [message, setMessage] = useState('')
  const [saving, setSaving] = useState(false)
  const [selected, setSelected] = useState(null)
  const [fullscreen, setFullscreen] = useState(Boolean(document.fullscreenElement))
  const sending = useRef(null)
  const submitting = useRef(false)
  const active = state.status === 'in-progress'
  const terminal = state.status === 'submitted' || state.status === 'cancelled'
  const secondsLeft = useSecondsLeft(state.endsAt, state.serverNow)

  const submit = useCallback(async (reason) => {
    if (submitting.current) return
    submitting.current = true
    try {
      if (reason !== 'Page reloaded') await sending.current?.catch(() => {})
      const result = await api('/attempts/submit', {
        method: 'POST', body: { reason }, token, keepalive: true,
      })
      setState(result)
    } catch (failure) {
      setMessage(failure.message)
      submitting.current = false
      refresh()
    }
  }, [refresh, setState, token])

  useAntiCheat(active && state.antiCheat, submit)

  useEffect(() => {
    const update = () => setFullscreen(Boolean(document.fullscreenElement))
    document.addEventListener('fullscreenchange', update)
    return () => document.removeEventListener('fullscreenchange', update)
  }, [])

  useEffect(() => {
    if (active && state.antiCheat && fullscreenSupported() && !document.fullscreenElement) {
      const timer = setTimeout(() => submit('Left fullscreen'), 0)
      return () => clearTimeout(timer)
    }
    if (terminal) leaveFullscreen()
  }, [active, state.antiCheat, submit, terminal])

  async function saveOption(optionIndex) {
    if (sending.current || submitting.current || !secondsLeft) return
    const questionId = state.question.id
    setSaving(true)
    setMessage('')
    const request = api('/attempts/answer', { method: 'PUT', token, body: { questionId, optionIndex } })
    sending.current = request
    try {
      await request
      setSelected({ questionId, optionIndex })
    } catch (failure) {
      setMessage('Could not save your answer. ' + failure.message)
      refresh()
    } finally {
      sending.current = null
      setSaving(false)
    }
  }

  if (terminal) return <AttemptResult result={state} token={token} />
  if (error?.status === 401 || error?.status === 404) {
    return (
      <div className="join-card">
        <QuizClassDetails quiz={state} />
        <h1>Session Unavailable</h1>
        <p className="error">{error.message}</p>
        <Link className="link" to="/">Go to home</Link>
      </div>
    )
  }
  const connectionMessage = error ? 'Connection interrupted. Reconnecting…' : message

  if (!active || !state.question) {
    return (
      <div className="join-card">
        <QuizClassDetails quiz={state} />
        <h1>Waiting Room</h1>
        <p>{state.quizTitle}</p>
        <p role="status">Waiting for the teacher to start the quiz.</p>
        {state.antiCheat && fullscreenSupported() && !fullscreen && (
          <>
            <p>Enter fullscreen before the teacher starts.</p>
            <button onClick={() => document.documentElement.requestFullscreen().catch(() => setMessage('Fullscreen could not open. Try again.'))}>
              Enter fullscreen
            </button>
          </>
        )}
        {connectionMessage && <p className="error" role="alert">{connectionMessage}</p>}
      </div>
    )
  }

  const answer = selected?.questionId === state.question.id ? selected.optionIndex : state.answer
  return (
    <div className="join-card wide">
      <QuizClassDetails quiz={state} />
      <div className="quiz-top">
        <span>Question {state.questionNumber} of {state.total}</span>
        <span className={secondsLeft <= 10 ? 'timer low' : 'timer'}>Time left: {secondsLeft}s</span>
      </div>
      <progress className="quiz-progress" aria-label="Question progress" value={state.questionNumber} max={state.total} />
      <h2 key={state.question.id} className="question">{state.question.text}</h2>
      {state.question.options.map((option, index) => (
        <button key={option.index} className={answer === option.index ? 'option selected' : 'option'}
          aria-pressed={answer === option.index} disabled={!secondsLeft || saving}
          onClick={() => saveOption(option.index)}>
          <span className="option-letter" aria-hidden="true">{String.fromCharCode(65 + index)}</span>
          <span className="option-copy">{option.text}</span>
        </button>
      ))}
      {!secondsLeft && <p className="hint" role="status">Time is up. Waiting for the teacher.</p>}
      {connectionMessage && <p className="error" role="alert">{connectionMessage}</p>}
    </div>
  )
}
