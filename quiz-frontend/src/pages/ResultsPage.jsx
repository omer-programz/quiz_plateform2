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
  const [closingSession, setClosingSession] = useState(false)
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
      const result = await api('/results/' + quizId + '/visibility', {
        method: 'PUT', auth: true, body: { showResults },
      })
      setPublication(showResults
        ? `Results published successfully for ${result.publishedCount} completed ${result.publishedCount === 1 ? 'submission' : 'submissions'}. Students can now view their grades using their private results code.`
        : 'Results hidden from students. You can publish them again when ready.')
      await load()
    } catch (failure) { setError(failure.message) }
    finally { setPublishing(false) }
  }

  async function closeJoinCode() {
    setClosingSession(true); setError(''); setPublication('')
    try {
      await api('/quizzes/' + quizId + '/session/close', { method: 'POST', auth: true })
      setPublication('Join code closed. Students who have already started can finish; publish results when all submissions are graded.')
      await load()
    } catch (failure) { setError(failure.message) }
    finally { setClosingSession(false) }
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

  const activeCount = attempts.filter((attempt) => ['waiting', 'in-progress'].includes(attempt.status)).length
  const gradeDistribution = ['A', 'B', 'C', 'D', 'F'].map((grade) => {
    const count = graded.filter((attempt) => attempt.grading.grade === grade).length
    return { grade, count, percent: graded.length ? Math.round((count / graded.length) * 100) : 0 }
  })

  if (presenting) return (
    <main className="classroom-results" aria-label="Classroom results presentation">
      <div className="classroom-results-shell">
        <header className="classroom-results-header">
          <div className="classroom-brandline">
            <span className="classroom-brand-mark">Q</span>
            <span className="classroom-brand-label">QUIZORA / CLASSROOM REPORT</span>
            <span className="classroom-live"><i /> LIVE UPDATES</span>
          </div>
          <div className="classroom-header-main">
            <div>
              <span className="classroom-kicker">ASSESSMENT SUMMARY</span>
              <h1>{data.quiz.title}</h1>
              <p>Class performance at a glance. This report refreshes automatically every 10 seconds.</p>
            </div>
            <div className="classroom-header-actions">
              <button
                className="classroom-publish"
                onClick={() => changeVisibility(!data.quiz.showResults)}
                disabled={publishing || (!data.quiz.showResults && !data.publication?.canPublish)}
              >
                {publishing ? 'Updating…' : data.quiz.showResults ? 'Hide student results' : 'Publish results'}
              </button>
              <button className="classroom-exit" onClick={() => setPresenting(false)}>Exit presentation</button>
            </div>
          </div>
        </header>

        <section className="classroom-stat-grid" aria-label="Class performance summary">
          <article className="classroom-stat-card">
            <span className="classroom-stat-icon">✓</span>
            <div><strong>{data.finishedCount}</strong><span>Submitted</span><small>Completed assessments</small></div>
          </article>
          <article className="classroom-stat-card">
            <span className="classroom-stat-icon">◎</span>
            <div><strong>{graded.length}</strong><span>Graded</span><small>Results ready</small></div>
          </article>
          <article className="classroom-stat-card classroom-stat-featured">
            <span className="classroom-stat-icon">↗</span>
            <div><strong>{average}</strong><span>Class average</span><small>Marks earned per student</small></div>
          </article>
          <article className="classroom-stat-card">
            <span className="classroom-stat-icon">◷</span>
            <div><strong>{activeCount}</strong><span>Still active</span><small>Waiting or in progress</small></div>
          </article>
        </section>

        <div className="classroom-results-grid">
          <section className="classroom-panel classroom-grade-panel" aria-labelledby="classroom-grade-title">
            <div className="classroom-panel-heading">
              <div><span className="classroom-kicker">PERFORMANCE BREAKDOWN</span><h2 id="classroom-grade-title">Grade distribution</h2></div>
              <span className="classroom-panel-count">{graded.length} graded</span>
            </div>
            {graded.length ? (
              <div className="classroom-grade-list">
                {gradeDistribution.map(({ grade, count, percent }) => (
                  <div className="classroom-grade-row" key={grade}>
                    <div className="classroom-grade-label"><strong>{grade}</strong><small>{percent}%</small></div>
                    <div className="classroom-grade-track" role="progressbar" aria-label={`Grade ${grade}`} aria-valuemin={0} aria-valuemax={100} aria-valuenow={percent}>
                      <span style={{ width: percent + '%' }} />
                    </div>
                    <b>{count}</b>
                  </div>
                ))}
              </div>
            ) : (
              <div className="classroom-empty-grade"><span>◎</span><strong>Grades will appear here</strong><p>Once submissions have been graded, the class distribution will update automatically.</p></div>
            )}
          </section>

          <aside className="classroom-panel classroom-release-panel" aria-labelledby="classroom-release-title">
            <span className="classroom-kicker">STUDENT ACCESS</span>
            <h2 id="classroom-release-title">Results availability</h2>
            <div className={data.quiz.showResults ? 'classroom-release-state is-published' : 'classroom-release-state is-hidden'}>
              <i />{data.quiz.showResults ? 'Published to students' : 'Not released yet'}
            </div>
            <p>{data.quiz.showResults
              ? 'Students can now view their published grades from the My Results page.'
              : 'Students can see that their submission was received. Their grades remain hidden until you publish them.'}</p>
            {!data.quiz.showResults && !data.publication?.canPublish && <ul className="classroom-publication-blockers">
              {(data.publication?.blockers || ['Refresh this report to check publication readiness.']).map((blocker) => <li key={blocker}>{blocker}</li>)}
            </ul>}
            <div className="classroom-release-metrics">
              <div><strong>{pending}</strong><span>Awaiting grading</span></div>
              <div><strong>{activeCount}</strong><span>Still active</span></div>
            </div>
          </aside>
        </div>

        <footer className="classroom-results-footer">
          <span><i /> Live class report · refreshes every 10 seconds</span>
          <span>Students need their roll number and private results code to view past submissions.</span>
        </footer>
        {error && <p className="classroom-results-error" role="alert">{error}</p>}
      </div>
    </main>
  )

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
        {!data.quiz.showResults && data.publication?.openSessionCount > 0 && data.quiz.mode !== 'live' && (
          <button className="small secondary" disabled={closingSession} onClick={closeJoinCode}>
            {closingSession ? 'Closing join code…' : 'Close active join code'}
          </button>
        )}
        <button
          className="small"
          disabled={publishing || (!data.quiz.showResults && !data.publication?.canPublish)}
          onClick={() => changeVisibility(!data.quiz.showResults)}
        >
          {publishing ? 'Updating…' : data.quiz.showResults ? 'Hide student results' : 'Publish results to students'}
        </button>
        <button className="small secondary" onClick={() => setPresenting(true)}>Present class results</button>
        {data.quiz.gradingMode === 'evaluation' && data.analysis.some((question) => question.type === 'mcq') && <button className="small" onClick={() => { setPublication(''); setEditingKey(true) }} disabled={!data.finishedCount || editingKey}>Set MCQ answer key</button>}
        <button className="small secondary" onClick={exportCsv} disabled={!attempts.length}>Download CSV</button>
      </div>
      {writtenCount > 0 && <p className="grade-status">{writtenCount} written-response question{writtenCount === 1 ? '' : 's'} can be graded individually when answered. Blank responses automatically receive zero marks.</p>}
      {pending > 0 && <p className="grade-status">{pending} {pending === 1 ? 'submission is' : 'submissions are'} awaiting a complete grade.</p>}
      {!data.quiz.showResults && !data.publication?.canPublish && (
        <div className="publication-readiness" role="status">
          <strong>Results are not ready to publish yet.</strong>
          <ul>{(data.publication?.blockers || ['Refresh to check whether results are ready.']).map((blocker) => <li key={blocker}>{blocker}</li>)}</ul>
        </div>
      )}
      {!data.quiz.showResults && data.publication?.canPublish && (
        <p className="publication-ready-note" role="status">All join codes are closed and every submission is graded. Results are ready to publish.</p>
      )}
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
