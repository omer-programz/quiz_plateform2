import { useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { api, getToken } from '../api'
import { useLiveState, useSecondsLeft } from '../hooks/useLiveState'

export default function LiveHost() {
  const { code } = useParams()
  const path = '/live/' + code
  const { state, setState, error } = useLiveState({ code, path, role: 'host', token: getToken() })
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState('')
  const seconds = useSecondsLeft(state?.endsAt, state?.serverNow)

  async function advance(action) {
    if (action === 'finish' && state.phase === 'lobby' && !window.confirm('Cancel this live lobby?')) return
    if (action === 'finish' && seconds > 0 && !window.confirm('Finish the quiz now and submit the saved answers?')) return
    setBusy(true)
    setMessage('')
    try {
      const updated = await api(path + '/advance', {
        method: 'POST',
        auth: true,
        body: { action, expectedPhase: state.phase, expectedQuestion: state.questionNumber === null ? null : state.questionNumber - 1 },
      })
      setState((previous) => previous?.serverNow > updated.serverNow ? previous : updated)
    } catch (failure) {
      setMessage(failure.message)
    } finally {
      setBusy(false)
    }
  }

  if (!state) {
    return (
      <div className="join-card">
        <h1>Live Session</h1>
        <p role="status">{error?.message || 'Loading…'}</p>
        <Link className="link" to="/teacher/dashboard">Back to dashboard</Link>
      </div>
    )
  }

  const { phase, participants, total, title, questionNumber, questionText, quizId } = state
  return (
    <div className="join-card wide">
      <h1>{title}</h1>
      {phase === 'lobby' && <p>Join code <span className="code-badge">{code}</span></p>}
      {phase === 'question' && (
        <>
          <div className="quiz-top">
            <span>Question {questionNumber} of {total}</span>
            <span className="timer">Time left: {seconds}s</span>
          </div>
          <h2 className="question">{questionText}</h2>
        </>
      )}
      {phase === 'finished' && <p role="status">The live session has ended.</p>}
      <h3>Students ({participants.length})</h3>
      {participants.length ? (
        <ul className="rules">
          {participants.map(({ id, studentName, status }) => (
            <li key={id}>{studentName}{status === 'submitted' ? ' · Submitted' : ''}</li>
          ))}
        </ul>
      ) : <p>Waiting for students to join.</p>}
      {(error || message) && <p className="error" role="alert">{message || error.message}</p>}
      <div className="toolbar">
        {phase === 'lobby' && (
          <button className="small" disabled={busy || !participants.length} onClick={() => advance('start')}>Start Live Quiz</button>
        )}
        {phase === 'question' && questionNumber < total && (
          <button className="small" disabled={busy || seconds > 0} onClick={() => advance('next')}>Next Question</button>
        )}
        {phase !== 'finished' && (
          <button className="small secondary" disabled={busy} onClick={() => advance('finish')}>
            {phase === 'lobby' ? 'Cancel Lobby' : 'Finish Live Quiz'}
          </button>
        )}
        {phase === 'finished' && <Link className="link" to={'/teacher/results/' + quizId}>View results</Link>}
      </div>
      <Link className="link" to="/teacher/dashboard">Back to dashboard</Link>
    </div>
  )
}
