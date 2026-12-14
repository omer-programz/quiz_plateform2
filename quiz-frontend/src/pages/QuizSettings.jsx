import { useEffect, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { api, clearLogin } from '../api'
import './builder.css'

function localDateTime(value) {
  if (!value) return ''
  const date = new Date(value)
  return new Date(date.getTime() - date.getTimezoneOffset() * 60000).toISOString().slice(0, 16)
}

export default function QuizSettings() {
  const { quizId } = useParams()
  const navigate = useNavigate()
  const [title, setTitle] = useState('')
  const [department, setDepartment] = useState('')
  const [classSection, setClassSection] = useState('')
  const [opensAt, setOpensAt] = useState('')
  const [closesAt, setClosesAt] = useState('')
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')

  useEffect(() => {
    const controller = new AbortController()
    api('/quizzes/' + quizId, { auth: true, signal: controller.signal }).then(({ quiz }) => {
      if (controller.signal.aborted) return
      setTitle(quiz.title)
      setDepartment(quiz.department || '')
      setClassSection(quiz.classSection || '')
      setOpensAt(localDateTime(quiz.opensAt))
      setClosesAt(localDateTime(quiz.closesAt))
    }).catch(failure => {
      if (controller.signal.aborted) return
      if (failure.status === 401) { clearLogin(); navigate('/teacher/login') }
      else setError(failure.message)
    }).finally(() => { if (!controller.signal.aborted) setLoading(false) })
    return () => controller.abort()
  }, [quizId, navigate])

  async function save(event) {
    event.preventDefault()
    if (title.trim().length < 3) return setError('Title must be at least 3 characters')
    const opening = opensAt ? new Date(opensAt) : null
    const closing = closesAt ? new Date(closesAt) : null
    if ((opening || closing) && (!opening || !closing || !(opening < closing))) return setError('Set a valid opening time and a later closing time')
    setSaving(true); setError(''); setNotice('')
    try {
      await api('/quizzes/' + quizId, { method: 'PATCH', auth: true, body: {
        title: title.trim(), department, classSection,
        opensAt: opening?.toISOString() ?? null, closesAt: closing?.toISOString() ?? null,
      } })
      setNotice('Assessment details saved. Existing student answers and grades were not changed.')
    } catch (failure) {
      if (failure.status === 401) { clearLogin(); navigate('/teacher/login'); return }
      setError(failure.message)
    } finally { setSaving(false) }
  }

  if (loading) return <main className="join-card"><h1>Assessment settings</h1><p>Loading…</p></main>
  return <main className="join-card wide builder-card">
    <header className="builder-heading"><div><span className="eyebrow">ASSESSMENT STUDIO / HISTORY</span><h1>Edit assessment details</h1><p>Update the saved assessment without changing completed student work.</p></div><span className="builder-step-pill">EDIT</span></header>
    <div className="history-optional"><strong>Historical assessment protection</strong><p>Because this assessment has already had a session, its questions, answer key and grading structure are locked. You can update its title, class details and schedule without altering past submissions.</p></div>
    <form onSubmit={save} className="builder-section">
      <label className="field-label" htmlFor="settings-title">Assessment title</label>
      <input id="settings-title" className="builder-title-input" maxLength={200} value={title} onChange={e => setTitle(e.target.value)} required />
      <div className="builder-grid two">
        <label>Department<input maxLength={100} value={department} onChange={e => setDepartment(e.target.value)} /></label>
        <label>Class / section<input maxLength={100} value={classSection} onChange={e => setClassSection(e.target.value)} /></label>
        <label>Opens at<input type="datetime-local" value={opensAt} onChange={e => setOpensAt(e.target.value)} /></label>
        <label>Closes at<input type="datetime-local" value={closesAt} onChange={e => setClosesAt(e.target.value)} /></label>
      </div>
      <p className="hint">Close any active join code before changing the schedule. Leave both schedule fields blank for no schedule restriction.</p>
      {error && <p className="error" role="alert">{error}</p>}
      {notice && <p className="grade-status" role="status">{notice}</p>}
      <div className="toolbar"><button disabled={saving}>{saving ? 'Saving…' : 'Save assessment details'}</button><Link className="link" to={'/teacher/results/' + quizId}>View submissions</Link><button type="button" className="secondary" onClick={() => navigate('/teacher/dashboard')}>Back to dashboard</button></div>
    </form>
  </main>
}
