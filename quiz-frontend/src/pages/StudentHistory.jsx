import { useEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { api } from '../api'
import { normalizeHistoryCode, validHistoryCode } from '../studentHistory'
import AnswerReview from './AnswerReview'
import EntryNavigation from './EntryNavigation'
import './results.css'

export default function StudentHistory() {
  const [rollNumber, setRollNumber] = useState('')
  const [historyCode, setHistoryCode] = useState('')
  const [code, setCode] = useState('')
  const [records, setRecords] = useState(null)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const request = useRef(null)
  useEffect(() => () => request.current?.abort(), [])

  function clear() {
    request.current?.abort()
    setRecords(null); setError(''); setBusy(false)
  }

  async function lookup(event) {
    event.preventDefault()
    clear()
    if (!validHistoryCode(historyCode)) return setError('Enter your 32-character private results code.')
    const controller = new AbortController()
    request.current = controller
    setBusy(true)
    try {
      const data = await api('/attempts/history', { method: 'POST', signal: controller.signal, body: {
        rollNumber: rollNumber.trim().toUpperCase(), historyCode: normalizeHistoryCode(historyCode), code,
      } })
      if (!controller.signal.aborted) setRecords(data.attempts)
    } catch (failure) {
      if (!controller.signal.aborted) setError(failure.message)
    } finally { if (!controller.signal.aborted) setBusy(false) }
  }

  return <main className="join-card wide student-history-page">
    <header><span className="eyebrow">QUIZORA / STUDENT WORKSPACE</span><h1>My results</h1><p>Use your roll number and private results code. The classroom join code is optional.</p></header>
    <form onSubmit={lookup} className="history-form">
      <label className="join-label" htmlFor="history-roll">Roll number</label>
      <input id="history-roll" required maxLength={40} autoComplete="off" value={rollNumber} onChange={e => { clear(); setRollNumber(e.target.value) }} />
      <label className="join-label" htmlFor="history-secret">Private results code</label>
      <input id="history-secret" required type="password" autoComplete="off" spellCheck={false} maxLength={32} value={historyCode} onChange={e => { clear(); setHistoryCode(e.target.value) }} />
      <label className="join-label" htmlFor="history-quiz">Quiz code (optional)</label>
      <input id="history-quiz" inputMode="numeric" maxLength={6} value={code} onChange={e => { clear(); setCode(e.target.value.replace(/\D/g, '')) }} placeholder="All quizzes" />
      <button disabled={busy}>{busy ? 'Loading results…' : records ? 'Refresh results' : 'View my results'}</button>
      {error && <p className="error" role="alert">{error}</p>}
    </form>
    {records && <section className="history-list" aria-live="polite">
      <div className="question-list-head"><h2>Past submissions</h2><button type="button" className="small secondary" onClick={() => { clear(); setHistoryCode(''); setRollNumber(''); setCode('') }}>Clear private results</button></div>
      {!records.length && <p>No matching submissions. Check your private code and roll number.</p>}
      {records.map(record => <article className="history-record" key={record.id}>
        <h3>{record.quizTitle}</h3><small>Quiz {record.code} · {new Date(record.submittedAt || record.startedAt).toLocaleString()}</small>
        <p>{record.status === 'cancelled' ? 'Cancelled' : record.status !== 'submitted' ? 'In progress / waiting' : record.resultsHidden ? 'Submitted · awaiting teacher release' : !record.grading ? 'Submitted · grading pending' : 'Result published'}</p>
        {record.grading && <strong>{record.score} / {record.total} marks · {record.grading.percent}% · Grade {record.grading.grade}</strong>}
        {record.review && <details><summary>View submitted answers</summary><AnswerReview answers={record.review} /></details>}
      </article>)}
    </section>}
    <Link className="link" to="/">Join a quiz</Link>
    <EntryNavigation />
  </main>
}
