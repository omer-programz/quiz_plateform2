import QuizClassDetails from './QuizClassDetails'
import { useCallback, useEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { api } from '../api'
import { useLiveState, useSecondsLeft } from '../hooks/useLiveState'
import { fullscreenSupported, leaveFullscreen, useAntiCheat } from '../hooks/useAntiCheat'
import AttemptResult from './AttemptResult'
import QuizoraObject from './QuizoraObject'

export default function LiveAttempt({ code, token, initialState }) {
  const { state, setState, error, refresh } = useLiveState({ code, token, initialState, path: '/attempts/me', role: 'student' })
  const [message, setMessage] = useState('')
  const [saving, setSaving] = useState(false)
  const [selected, setSelected] = useState(null)
  const [textAnswer, setTextAnswer] = useState('')
  const [fullscreen, setFullscreen] = useState(Boolean(document.fullscreenElement))
  const sending = useRef(null)
  const textTimer = useRef(null)
  const textPending = useRef(null)
  const textSaveQueue = useRef(Promise.resolve())
  const currentQuestionId = useRef(null)
  const submitting = useRef(false)
  const active = state.status === 'in-progress'
  const terminal = state.status === 'submitted' || state.status === 'cancelled'
  const secondsLeft = useSecondsLeft(state.endsAt, state.serverNow)

  useEffect(() => {
    // Polling may update state.answer while the student is typing. Only seed the
    // editor when the active question changes, never on every saved-answer update.
    if (currentQuestionId.current !== state.question?.id) {
      currentQuestionId.current = state.question?.id
      if (state.question?.type !== 'mcq') {
        setTextAnswer(typeof state.answer === 'string' ? state.answer : '')
      }
    }
  }, [state.question?.id, state.answer, state.question?.type])

  const saveText = useCallback((pending) => {
    if (!pending?.questionId) return Promise.resolve()
    if (!secondsLeft) {
      if (textPending.current === pending) textPending.current = null
      setSaving(false)
      return Promise.resolve()
    }

    if (textPending.current === pending) textPending.current = null
    setSaving(true)

    // Serialize writes so a slower, older request can never overwrite a newer draft.
    const request = textSaveQueue.current.catch(() => {}).then(() => api('/attempts/answer', {
      method: 'PUT',
      token,
      body: { questionId: pending.questionId, textAnswer: pending.value },
    }))
    textSaveQueue.current = request

    request.then(() => {
      setState((previous) => previous.question?.id === pending.questionId
        ? { ...previous, answer: pending.value }
        : previous)
    }).catch((failure) => {
      setMessage('Could not save your response. ' + failure.message)
      refresh()
    }).finally(() => {
      if (textSaveQueue.current === request && textPending.current === null && textTimer.current === null) {
        setSaving(false)
      }
    })

    return request
  }, [refresh, secondsLeft, setState, token])

  const submit = useCallback(async (reason) => {
    if (submitting.current) return
    submitting.current = true
    try {
      if (textTimer.current) {
        clearTimeout(textTimer.current)
        textTimer.current = null
      }
      if (textPending.current !== null) await saveText(textPending.current).catch(() => {})
      await textSaveQueue.current.catch(() => {})
      await sending.current?.catch(() => {})
      const result = await api('/attempts/submit', { method: 'POST', body: { reason }, token, keepalive: true })
      setState(result)
    } catch (failure) {
      setMessage(failure.message); submitting.current = false; refresh()
    }
  }, [refresh, saveText, setState, token])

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
  useEffect(() => () => { if (textTimer.current) clearTimeout(textTimer.current) }, [])

  async function saveOption(optionIndex) {
    if (sending.current || submitting.current || !secondsLeft) return
    const questionId = state.question.id
    setSaving(true); setMessage('')
    const request = api('/attempts/answer', { method: 'PUT', token, body: { questionId, optionIndex } })
    sending.current = request
    try { await request; setSelected({ questionId, optionIndex }) }
    catch (failure) { setMessage('Could not save your answer. ' + failure.message); refresh() }
    finally { sending.current = null; setSaving(false) }
  }

  function changeText(value) {
    const words = value.trim() ? value.trim().split(/\s+/).length : 0
    if (state.question?.maxWords && words > state.question.maxWords) {
      setMessage('This response is limited to ' + state.question.maxWords + ' words.')
      return
    }
    setSaving(true)
    setTextAnswer(value)
    textPending.current = { questionId: state.question.id, value }
    if (textTimer.current) clearTimeout(textTimer.current)
    textTimer.current = setTimeout(() => {
      textTimer.current = null
      if (textPending.current !== null) saveText(textPending.current)
    }, 750)
  }

  function flushText() {
    if (textTimer.current) {
      clearTimeout(textTimer.current)
      textTimer.current = null
    }
    if (textPending.current !== null) saveText(textPending.current)
  }

  if (terminal) return <AttemptResult result={state} token={token} />
  if (error?.status === 401 || error?.status === 404) return (
    <div className="join-card"><QuizClassDetails quiz={state} /><h1>Session unavailable</h1><p className="error">{error.message}</p><Link className="link" to="/">Go to home</Link></div>
  )
  const connectionMessage = error ? 'Connection interrupted. Reconnecting…' : message
  if (!active || !state.question) return (
    <div className="join-card student-lobby"><QuizClassDetails quiz={state} /><span className="eyebrow">LIVE ASSESSMENT</span><h1>Waiting room</h1><p>{state.quizTitle}</p><p role="status">Your teacher will start the assessment shortly.</p>
      {state.antiCheat && fullscreenSupported() && !fullscreen && <button onClick={() => document.documentElement.requestFullscreen().catch(() => setMessage('Fullscreen could not open. Try again.'))}>Enter fullscreen</button>}
      {connectionMessage && <p className="error" role="alert">{connectionMessage}</p>}
    </div>
  )

  const question = state.question
  const answer = selected?.questionId === question.id ? selected.optionIndex : state.answer
  const wordCount = textAnswer.trim() ? textAnswer.trim().split(/\s+/).length : 0
  return (
    <main className="join-card wide student-exam">
      <header className="student-exam-head"><div><span className="eyebrow">LIVE ASSESSMENT</span><h1>{state.quizTitle}</h1><p className="exam-subtitle">Follow the class pace and submit each response in time.</p></div><div className="exam-head-aside"><QuizoraObject kind="hourglass" /><span className="student-live-pill"><i/> Live</span></div></header>
      <div className="quiz-top"><span>Question {state.questionNumber} <span className="muted-inline">of {state.total}</span></span><span className={secondsLeft <= 10 ? 'timer low' : 'timer'}>Time left: {secondsLeft}s</span></div>
      <progress className="quiz-progress" aria-label="Question progress" value={state.questionNumber} max={state.total} />
      <div className="question-meta-line"><span>{question.type === 'mcq' ? 'MULTIPLE CHOICE' : question.type === 'short' ? 'SHORT ANSWER' : 'LONG ANSWER'}</span><span>{question.marks} marks</span></div>
      <h2 key={question.id} className="question">{question.text}</h2>
      {question.type === 'mcq' ? question.options.map((option, index) => (
        <button key={option.index} className={answer === option.index ? 'option selected' : 'option'} aria-pressed={answer === option.index} disabled={!secondsLeft || saving}
          onClick={() => saveOption(option.index)}><span className="option-letter">{String.fromCharCode(65 + index)}</span><span className="option-copy">{option.text}</span></button>
      )) : (
        <div className="written-answer-box">
          <label htmlFor="live-written-answer">Your response</label>
          <textarea id="live-written-answer" rows={question.type === 'short' ? 4 : 8} maxLength={30000} value={textAnswer}
            placeholder="Write your answer here…" disabled={!secondsLeft}
            onChange={(event) => changeText(event.target.value)}
            onBlur={flushText}
            onBeforeInput={(event) => {
              if (state.preventPaste && event.nativeEvent.inputType === 'insertFromPaste') event.preventDefault()
            }}
            onPaste={(event) => { if (state.preventPaste) event.preventDefault() }}
            onDrop={(event) => { if (state.preventPaste) event.preventDefault() }} />
          <div className="written-answer-footer"><span>{wordCount}{question.maxWords ? ' / ' + question.maxWords : ''} words</span><span>{saving ? 'Saving…' : 'Auto-saved'}</span></div>
          {state.preventPaste && <small className="paste-note">Clipboard paste is disabled.</small>}
        </div>
      )}
      {!secondsLeft && <p className="hint" role="status">Time is up. Waiting for the teacher to continue.</p>}
      {connectionMessage && <p className="error" role="alert">{connectionMessage}</p>}
    </main>
  )
}
