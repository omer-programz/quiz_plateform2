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
    setBusy(true); setMessage('')
    try {
      const updated = await api(path + '/advance', {
        method: 'POST', auth: true,
        body: { action, expectedPhase: state.phase, expectedQuestion: state.questionNumber === null ? null : state.questionNumber - 1 },
      })
      setState((previous) => previous?.serverNow > updated.serverNow ? previous : updated)
    } catch (failure) { setMessage(failure.message) }
    finally { setBusy(false) }
  }

  if (!state) return <div className="join-card"><h1>Live session</h1><p role="status">{error?.message || 'Loading…'}</p><Link className="link" to="/teacher/dashboard">Back to dashboard</Link></div>

  const { phase, participants, total, title, questionNumber, questionText, questionType, questionMarks, quizId } = state
  return (
    <main className="join-card wide live-host-panel">
      <header className="results-heading"><div><span className="eyebrow">TEACHER / LIVE CLASSROOM</span><h1>{title}</h1><p>Manage the live assessment and monitor student participation.</p></div><span className={'result-status-pill ' + phase}>{phase === 'lobby' ? 'Waiting room' : phase === 'question' ? 'Live now' : 'Finished'}</span></header>
      {phase === 'lobby' && <section className="live-code-panel"><span>STUDENT JOIN CODE</span><strong>{code}</strong><small>Share this six-digit code with your class.</small></section>}
      {phase === 'question' && <>
        <div className="quiz-top"><span>Question {questionNumber} of {total}</span><span className={seconds <= 10 ? 'timer low' : 'timer'}>Time left: {seconds}s</span></div>
        <div className="question-meta-line"><span>{questionType === 'mcq' ? 'MULTIPLE CHOICE' : questionType === 'short' ? 'SHORT ANSWER' : 'LONG ANSWER'}</span><span>{questionMarks} marks</span></div>
        <h2 className="question">{questionText}</h2>
      </>}
      {phase === 'finished' && <p role="status">The live session has ended.</p>}
      <section className="live-participants"><div className="question-list-head"><h2>Participants</h2><span>{participants.length} joined</span></div>
        {participants.length ? <ul className="rules">{participants.map(({ id, studentName, status }) => <li key={id}>{studentName}{status === 'submitted' ? ' · Submitted' : ''}</li>)}</ul> : <p>Waiting for students to join.</p>}
      </section>
      {(error || message) && <p className="error" role="alert">{message || error.message}</p>}
      <div className="toolbar">
        {phase === 'lobby' && <button className="small" disabled={busy || !participants.length} onClick={() => advance('start')}>Start live assessment</button>}
        {phase === 'question' && questionNumber < total && <button className="small" disabled={busy || seconds > 0} onClick={() => advance('next')}>Next question</button>}
        {phase !== 'finished' && <button className="small secondary" disabled={busy} onClick={() => advance('finish')}>{phase === 'lobby' ? 'Cancel lobby' : 'Finish assessment'}</button>}
        <Link className="link" to={'/teacher/results/' + quizId}>{phase === 'finished' ? 'View and publish results' : 'Monitor results'}</Link>
      </div>
      <Link className="link" to="/teacher/dashboard">Back to dashboard</Link>
    </main>
  )
}
