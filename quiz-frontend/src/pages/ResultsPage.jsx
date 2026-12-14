import { useCallback, useEffect, useRef, useState } from 'react'
import { useParams, useNavigate } from 'react-router-dom'
import { api, clearLogin } from '../api'
import AnswerKeyEditor from './AnswerKeyEditor'
import AnswerReview from './AnswerReview'
import WrittenGradeEditor from './WrittenGradeEditor'
import './results.css'
import { gradePresentation } from '../gradePresentation'
import QuizoraObject from './QuizoraObject'

function formatTime(ms) {
  const total = Math.max(0, Math.round(ms / 1000))
  return Math.floor(total / 60) + 'm ' + String(total % 60).padStart(2, '0') + 's'
}
function statusOf(attempt) {
  if (attempt.status === 'waiting') return 'Waiting'
  if (attempt.status === 'cancelled') return 'Cancelled'
  if (attempt.status === 'in-progress') return 'In progress'
  if (['Submitted by student', 'Finished by teacher'].includes(attempt.reason)) return 'Submitted'
  if (attempt.reason === 'Time is up') return 'Time up'
  return 'Auto-submitted'
}
function timeTaken(attempt) {
  if (attempt.status !== 'submitted' || !attempt.submittedAt) return '-'
  return formatTime(new Date(attempt.submittedAt) - new Date(attempt.startedAt))
}

function ResultsPage() {
  const { quizId } = useParams()
  const navigate = useNavigate()
  const [data, setData] = useState(null)
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(true)
  const [editingKey, setEditingKey] = useState(false)
  const [publication, setPublication] = useState('')
  const [publishing, setPublishing] = useState(false)
  const [presenting, setPresenting] = useState(false)
  const [review, setReview] = useState(null)
  const [editingAttempt, setEditingAttempt] = useState(null)
  const [studentName, setStudentName] = useState('')
  const [studentRoll, setStudentRoll] = useState('')
  const [savingStudent, setSavingStudent] = useState(false)
  const reviewRequest = useRef(null)

  const load = useCallback(async () => {
    try {
      const response = await api('/results/' + quizId, { auth: true })
      setData(response); setError('')
    } catch (failure) {
      if (failure.status === 401) { clearLogin(); navigate('/teacher/login'); return }
      setError(failure.message)
    } finally { setLoading(false) }
  }, [navigate, quizId])

  useEffect(() => {
    Promise.resolve().then(load)
    const id = setInterval(load, 10000)
    return () => clearInterval(id)
  }, [load])
  useEffect(() => () => reviewRequest.current?.abort(), [])

  useEffect(() => {
    if (!presenting) return
    const close = event => { if (event.key === 'Escape') setPresenting(false) }
    window.addEventListener('keydown', close)
    return () => window.removeEventListener('keydown', close)
  }, [presenting])

  async function changeVisibility(showResults) {
    setPublishing(true); setError(''); setPublication('')
    try {
      await api('/results/' + quizId + '/visibility', { method: 'PUT', auth: true, body: { showResults } })
      setPublication(showResults ? 'Completed grades are now visible to students. Pending grades will appear when ready.' : 'Student results are now hidden.')
      await load()
    } catch (failure) { setError(failure.message) }
    finally { setPublishing(false) }
  }

  function editStudent(attempt) {
    setEditingAttempt(attempt.id)
    setStudentName(attempt.name)
    setStudentRoll(attempt.rollNumber || '')
    setError('')
  }

  async function saveStudentDetails(event) {
    event.preventDefault()
    if (!editingAttempt) return
    setSavingStudent(true); setError('')
    try {
      await api('/results/' + quizId + '/attempts/' + editingAttempt, {
        method: 'PATCH', auth: true, body: { name: studentName, rollNumber: studentRoll },
      })
      setEditingAttempt(null)
      setPublication('Student details updated.')
      await load()
    } catch (failure) { setError(failure.message) }
    finally { setSavingStudent(false) }
  }

  async function deleteSubmission(attempt) {
    if (!window.confirm('Permanently delete the submission from ' + attempt.name + '? Their answers, grade and history record for this attempt will be removed.')) return
    setError('')
    try {
      await api('/results/' + quizId + '/attempts/' + attempt.id, { method: 'DELETE', auth: true })
      if (review?.id === attempt.id) closeReview()
      if (editingAttempt === attempt.id) setEditingAttempt(null)
      setPublication('Submission deleted.')
      await load()
    } catch (failure) { setError(failure.message) }
  }

  function closeReview() {
    reviewRequest.current?.abort()
    setReview(null)
  }

  async function reviewStudent(attempt) {
    reviewRequest.current?.abort()
    const controller = new AbortController()
    reviewRequest.current = controller
    setReview({ id: attempt.id, name: attempt.name })
    try {
      const result = await api(`/results/${quizId}/attempts/${attempt.id}`, { auth: true, signal: controller.signal })
      if (!controller.signal.aborted) setReview({ ...result, review: result.review.map((answer) => ({ ...answer, expectedAnswer: data?.analysis.find((question) => question.id === answer.id)?.expectedAnswer || '' })) })
    } catch (failure) {
      if (!controller.signal.aborted) setReview({ id: attempt.id, name: attempt.name, error: failure.message })
    }
  }

  function onPublished(count) {
    closeReview()
    setEditingKey(false)
    setPublication(`MCQ answer key published for ${count} ${count === 1 ? 'submission' : 'submissions'}.`)
    load()
  }

  async function onWrittenGradesSaved() {
    const selected = review ? { id: review.id, name: review.name } : null
    await load()
    if (selected) await reviewStudent(selected)
  }

  if (loading) return <div className="join-card"><h1>Loading results…</h1></div>
  if (!data) return <div className="join-card"><h1>Results</h1><p className="error">{error}</p><button onClick={() => navigate('/teacher/dashboard')}>Back to dashboard</button></div>

  const attempts = [...data.attempts].sort((a, b) => (b.score ?? -1) - (a.score ?? -1) || a.name.localeCompare(b.name))
  const graded = attempts.filter((attempt) => attempt.grading)
  const pending = data.finishedCount - graded.length
  const average = graded.length
    ? (graded.reduce((sum, attempt) => sum + attempt.score, 0) / graded.length).toFixed(1) + ' / ' + data.quiz.totalMarks
    : '—'
  const writtenCount = data.analysis.filter((question) => question.type !== 'mcq').length

  if (presenting) return <main className="classroom-results" aria-label="Classroom results presentation">
    <header><div><span className="eyebrow">QUIZORA / CLASSROOM RESULTS</span><h1>{data.quiz.title}</h1><p>Live class summary · refreshed every 10 seconds</p></div><button className="secondary" onClick={() => setPresenting(false)}>Exit presentation</button></header>
    <div className="stats results-stats"><div className="stat"><div className="stat-number">{data.finishedCount}</div><div className="stat-label">Submitted</div></div><div className="stat"><div className="stat-number">{graded.length}</div><div className="stat-label">Graded</div></div><div className="stat"><div className="stat-number">{average}</div><div className="stat-label">Average marks</div></div></div>
    <section><h2>Grade distribution</h2>{['A','B','C','D','F'].map(grade => {
      const count = graded.filter(a => a.grading.grade === grade).length
      return <div className="classroom-grade-row" key={grade}><strong>{grade}</strong><progress value={count} max={Math.max(1, graded.length)} /><span>{count}</span></div>
    })}<p>{pending} awaiting grading · {attempts.filter(a => ['waiting','in-progress'].includes(a.status)).length} still active</p></section>
    <p>Students: open My results and enter your private results code and roll number. {data.quiz.showResults ? 'Published grades are available.' : 'Your teacher has not released results yet.'}</p>
    {error && <p role="alert">{error}</p>}
  </main>

  function exportCsv() {
    const rows = [['Rank', 'Name', 'Roll number', 'Score', 'Total marks', 'Percent', 'Grade',
      'Marks earned', 'Wrong', 'Unanswered', 'Grading status', 'Status', 'Reason', 'Time taken']]
    attempts.forEach((attempt, index) => {
      const grade = attempt.grading
      rows.push([index + 1, attempt.name, attempt.rollNumber || '', attempt.score ?? '', attempt.total,
        grade ? grade.percent + '%' : '', grade?.grade ?? '', grade?.correct ?? '', grade?.wrong ?? '',
        grade?.unanswered ?? '', grade ? 'Graded' : attempt.status === 'submitted' ? 'Pending' : '',
        statusOf(attempt), attempt.reason || '', timeTaken(attempt)])
    })
    const csv = rows.map((row) => row.map((cell) => '"' + String(cell).replace(/"/g, '""') + '"').join(',')).join('\n')
    const blob = new Blob(['\uFEFF' + csv], { type: 'text/csv;charset=utf-8;' })
    const url = URL.createObjectURL(blob)
    const link = document.createElement('a')
    link.href = url; link.download = data.quiz.title + '-results.csv'; link.click()
    URL.revokeObjectURL(url)
  }

  return (
    <main className="join-card results results-studio">
      <header className="results-heading results-heading-3d">
        <div><span className="eyebrow">ASSESSMENT STUDIO / REPORTS</span><h1>{data.quiz.title}</h1><p>Review student performance and evaluate submitted work.</p></div>
        <div className="results-heading-art"><QuizoraObject kind="trophy" /></div>
        <span className="result-status-pill">{data.quiz.showResults ? 'Student results enabled' : 'Results hidden from students'}</span>
      </header>
      <div className="stats results-stats">
        <div className="stat"><div className="stat-number">{attempts.length}</div><div className="stat-label">Students joined</div></div>
        <div className="stat"><div className="stat-number">{data.finishedCount}</div><div className="stat-label">Submissions</div></div>
        <div className="stat"><div className="stat-number">{average}</div><div className="stat-label">Average marks</div></div>
        <div className="stat"><div className="stat-number">{pending}</div><div className="stat-label">Awaiting grading</div></div>
      </div>
      <div className="toolbar results-toolbar">
        <button className="small secondary" onClick={load}>Refresh</button>
        <button className="small" disabled={publishing} onClick={() => changeVisibility(!data.quiz.showResults)}>{publishing ? 'Updating…' : data.quiz.showResults ? 'Hide student results' : 'Publish student results'}</button>
        <button className="small secondary" onClick={() => setPresenting(true)}>Present class results</button>
        {data.quiz.gradingMode === 'evaluation' && data.analysis.some((question) => question.type === 'mcq') && <button className="small" onClick={() => { setPublication(''); setEditingKey(true) }} disabled={!data.finishedCount || editingKey}>Set MCQ answer key</button>}
        <button className="small secondary" onClick={exportCsv} disabled={!attempts.length}>Download CSV</button>
      </div>
      {writtenCount > 0 && <p className="grade-status">{writtenCount} written-response question{writtenCount === 1 ? '' : 's'} require individual teacher grading.</p>}
      {pending > 0 && <p className="grade-status">{pending} {pending === 1 ? 'submission is' : 'submissions are'} awaiting a complete grade.</p>}
      {publication && <p className="grade-status" role="status">{publication}</p>}
      {error && <p className="error" role="alert">{error}</p>}
      {editingKey && <AnswerKeyEditor quiz={data.quiz} questions={data.analysis} onCancel={() => setEditingKey(false)} onPublished={onPublished} />}

      <section className="results-section">
        <div className="question-list-head"><h2>Student submissions</h2><span>{attempts.length} records</span></div>
        {attempts.length === 0 ? <div className="empty-questions"><strong>No submissions yet</strong><small>Student attempts will appear here.</small></div> : (
          <div className="table-wrap student-table-wrap">
            <table className="results-table student-results-table">
              <thead><tr><th>#</th><th>Student</th><th>Score</th><th>Grade</th><th>Status</th><th>Time</th><th>Manage</th></tr></thead>
              <tbody>
                {attempts.map((attempt, index) => {
                  const done = attempt.status === 'submitted'
                  const status = statusOf(attempt)
                  return <tr key={attempt.id}>
                    <td data-label="Rank">{index + 1}</td>
                    <td data-label="Student"><strong>{attempt.name}</strong>{attempt.rollNumber && <small className="table-subtext">{attempt.rollNumber}</small>}</td>
                    <td data-label="Score">{attempt.grading ? attempt.score + ' / ' + attempt.total : done ? <span className="badge pending">Pending</span> : '—'}</td>
                    <td data-label="Grade">{attempt.grading ? <span className={'grade-pill ' + gradePresentation(attempt.grading).className}>{attempt.grading.grade} · {attempt.grading.percent}%</span> : '—'}</td>
                    <td data-label="Status"><span className={'badge ' + status.replace(' ', '-').toLowerCase()}>{status}</span></td>
                    <td data-label="Time">{timeTaken(attempt)}</td>
                    <td data-label="Manage"><div className="toolbar submission-actions">
                      {done && <button className="small secondary" onClick={() => reviewStudent(attempt)}>Review</button>}
                      {['submitted', 'cancelled'].includes(attempt.status) && <>
                        <button className="small secondary" onClick={() => editStudent(attempt)}>Edit student</button>
                        <button className="small remove" onClick={() => deleteSubmission(attempt)}>Delete</button>
                      </>}
                    </div></td>
                  </tr>
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {editingAttempt && <section className="grade-status review-panel">
        <h2>Edit student submission details</h2>
        <form onSubmit={saveStudentDetails} className="student-record-editor">
          <label>Student name<input maxLength={50} required value={studentName} onChange={event => setStudentName(event.target.value)} /></label>
          <label>Roll number<input maxLength={40} value={studentRoll} onChange={event => setStudentRoll(event.target.value)} /></label>
          <p className="hint">This updates the student identity attached to this submission. Answers and grading remain unchanged.</p>
          <div className="toolbar"><button disabled={savingStudent}>{savingStudent ? 'Saving…' : 'Save student details'}</button><button type="button" className="secondary" onClick={() => setEditingAttempt(null)}>Cancel</button></div>
        </form>
      </section>}

      {review && <section className="grade-status review-panel">
        <div className="toolbar"><h2>{review.name} — submitted answers</h2><button className="small secondary" onClick={closeReview}>Close</button></div>
        {review.error && <p className="error" role="alert">{review.error}</p>}
        {!review.review && !review.error && <p role="status">Loading submitted answers…</p>}
        {review.grading && <p><strong>{review.grading.correct} / {review.grading.totalMarks ?? review.total} marks</strong> · {review.grading.percent}% · Grade {review.grading.grade}</p>}
        {review.review && <AnswerReview answers={review.review} />}
        {review.review && <WrittenGradeEditor quizId={quizId} attempt={review} onSaved={onWrittenGradesSaved} />}
      </section>}

      <section className="results-section">
        <div className="question-list-head"><h2>Question analysis</h2><span>{data.analysis.length} questions</span></div>
        {graded.length === 0 ? <p>Analysis will appear after all required grading is complete.</p> : data.analysis.map((question, index) => {
          if (question.type !== 'mcq') return <div className="analysis-row" key={question.id}><div className="analysis-text">{index + 1}. {question.text}</div><span className="badge pending">Manual review · {question.marks} marks</span></div>
          const percent = Math.round((question.correctCount / graded.length) * 100)
          return <div className="analysis-row" key={question.id}>
            <div className="analysis-text">{index + 1}. {question.text}</div>
            <div className="bar"><div className="bar-fill" style={{ width: percent + '%' }} /></div>
            <div className="analysis-percent">{percent}% ({question.correctCount}/{graded.length})</div>
          </div>
        })}
      </section>
      <button className="secondary" onClick={() => navigate('/teacher/dashboard')}>Back to dashboard</button>
    </main>
  )
}

export default ResultsPage
