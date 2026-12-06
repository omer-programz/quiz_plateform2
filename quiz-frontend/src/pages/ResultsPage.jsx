import { useCallback, useEffect, useRef, useState } from 'react'
import { useParams, useNavigate } from 'react-router-dom'
import { api, clearLogin } from '../api'
import AnswerKeyEditor from './AnswerKeyEditor'
import AnswerReview from './AnswerReview'
import './results.css'
import { gradePresentation } from '../gradePresentation'

function formatTime(ms) {
  const total = Math.max(0, Math.round(ms / 1000))
  const m = Math.floor(total / 60)
  const s = total % 60
  return m + 'm ' + String(s).padStart(2, '0') + 's'
}

function statusOf(a) {
  if (a.status === 'waiting') return 'Waiting'
  if (a.status === 'cancelled') return 'Cancelled'
  if (a.status === 'in-progress') return 'In progress'
  if (['Submitted by student', 'Finished by teacher'].includes(a.reason)) return 'Submitted'
  if (a.reason === 'Time is up') return 'Time up'
  return 'Auto-submitted'
}

function timeTaken(a) {
  if (a.status !== 'submitted' || !a.submittedAt) return '-'
  return formatTime(new Date(a.submittedAt) - new Date(a.startedAt))
}

function ResultsPage() {
  const { quizId } = useParams()
  const navigate = useNavigate()
  const [data, setData] = useState(null)
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(true)
  const [editingKey, setEditingKey] = useState(false)
  const [publication, setPublication] = useState('')
  const [review, setReview] = useState(null)
  const reviewRequest = useRef(null)

  const load = useCallback(async () => {
    try {
      const d = await api('/results/' + quizId, { auth: true })
      setData(d)
      setError('')
    } catch (err) {
      if (err.status === 401) {
        clearLogin()
        navigate('/teacher/login')
        return
      }
      setError(err.message)
    } finally {
      setLoading(false)
    }
  }, [navigate, quizId])

  useEffect(() => {
    Promise.resolve().then(load)
    const id = setInterval(load, 10000)
    return () => clearInterval(id)
  }, [load])

  useEffect(() => () => reviewRequest.current?.abort(), [])

  function closeReview() {
    reviewRequest.current?.abort()
    setReview(null)
  }

  async function reviewStudent(attempt) {
    reviewRequest.current?.abort()
    const controller = new AbortController()
    reviewRequest.current = controller
    setReview({ name: attempt.name })
    try {
      const result = await api(`/results/${quizId}/attempts/${attempt.id}`, {
        auth: true, signal: controller.signal,
      })
      if (!controller.signal.aborted) setReview(result)
    } catch (err) {
      if (!controller.signal.aborted) setReview({ name: attempt.name, error: err.message })
    }
  }

  function onPublished(count) {
    closeReview()
    setEditingKey(false)
    setPublication(`Grades published for ${count} ${count === 1 ? 'submission' : 'submissions'}.`)
    load()
  }

  if (loading) {
    return (
      <div className="join-card">
        <h1>Loading...</h1>
      </div>
    )
  }

  if (!data) {
    return (
      <div className="join-card">
        <h1>Results</h1>
        <p className="error">{error}</p>
        <button onClick={() => navigate('/teacher/dashboard')}>Back to dashboard</button>
      </div>
    )
  }

  const attempts = [...data.attempts].sort(
    (a, b) => (b.score ?? -1) - (a.score ?? -1) || a.name.localeCompare(b.name)
  )
  const graded = attempts.filter((attempt) => attempt.grading)
  const pending = data.finishedCount - graded.length
  const autoCount = attempts.filter((a) => statusOf(a) === 'Auto-submitted').length
  const average = graded.length
    ? (graded.reduce((sum, a) => sum + a.score, 0) / graded.length).toFixed(1) + ' / ' + data.quiz.questionCount
    : '—'

  function exportCsv() {
    const rows = [
      ['Rank', 'Name', 'Score', 'Total', 'Percent', 'Grade', 'Correct', 'Wrong',
        'Unanswered', 'Grading status', 'Status', 'Reason', 'Time taken'],
    ]
    attempts.forEach((a, i) => {
      const grade = a.grading
      rows.push([
        i + 1,
        a.name,
        a.score ?? '',
        a.total,
        grade ? grade.percent + '%' : '',
        grade?.grade ?? '',
        grade?.correct ?? '',
        grade?.wrong ?? '',
        grade?.unanswered ?? '',
        grade ? 'Graded' : a.status === 'submitted' ? 'Pending' : '',
        statusOf(a),
        a.reason || '',
        timeTaken(a),
      ])
    })
    const csv = rows
      .map((r) => r.map((c) => '"' + String(c).replace(/"/g, '""') + '"').join(','))
      .join('\n')
    const blob = new Blob(['\uFEFF' + csv], { type: 'text/csv;charset=utf-8;' })
    const url = URL.createObjectURL(blob)
    const link = document.createElement('a')
    link.href = url
    link.download = data.quiz.title + '-results.csv'
    link.click()
    URL.revokeObjectURL(url)
  }

  return (
    <div className="join-card results">
      <h1>{data.quiz.title}: Results</h1>

      <div className="stats">
        <div className="stat">
          <div className="stat-number">{attempts.length}</div>
          <div className="stat-label">Students</div>
        </div>
        <div className="stat">
          <div className="stat-number">{data.finishedCount}</div>
          <div className="stat-label">Finished</div>
        </div>
        <div className="stat">
          <div className="stat-number">{average}</div>
          <div className="stat-label">Average score</div>
        </div>
        <div className="stat">
          <div className="stat-number">{autoCount}</div>
          <div className="stat-label">Auto-submitted</div>
        </div>
      </div>

      <div className="toolbar">
        <button className="small" onClick={load}>Refresh</button>
        <button className="small" onClick={() => {
          setPublication('')
          setEditingKey(true)
        }} disabled={!data.finishedCount || editingKey}>Evaluate &amp; grade</button>
        <button className="small" onClick={exportCsv} disabled={attempts.length === 0}>
          Download CSV
        </button>
      </div>
      {pending > 0 && <p className="grade-status">{pending} {pending === 1 ? 'submission' : 'submissions'} awaiting grading.</p>}
      {publication && <p className="grade-status" role="status">{publication}</p>}
      {error && <p className="error" role="alert">{error}</p>}
      {editingKey && (
        <AnswerKeyEditor quiz={data.quiz} questions={data.analysis}
          onCancel={() => setEditingKey(false)} onPublished={onPublished} />
      )}

      <h3>Student results</h3>
      {attempts.length === 0 ? (
        <p>No student has attempted this quiz yet.</p>
      ) : (
        <div className="table-wrap student-table-wrap">
          <table className="results-table student-results-table" role="table">
            <thead role="rowgroup">
              <tr role="row">
                <th role="columnheader" scope="col">#</th>
                <th role="columnheader" scope="col">Name</th>
                <th role="columnheader" scope="col">Score</th>
                <th role="columnheader" scope="col">Grade</th>
                <th role="columnheader" scope="col">Status</th>
                <th role="columnheader" scope="col">Reason</th>
                <th role="columnheader" scope="col">Time taken</th>
                <th role="columnheader" scope="col">Answers</th>
              </tr>
            </thead>
            <tbody role="rowgroup">
              {attempts.map((a, i) => {
                const done = a.status === 'submitted'
                const status = statusOf(a)
                return (
                  <tr key={a.id} role="row">
                    <td role="cell" data-label="Rank">{i + 1}</td>
                    <td role="cell" data-label="Name">{a.name}</td>
                    <td role="cell" data-label="Score">{a.grading ? a.score + ' / ' + a.total : done ? <span className="badge pending">Pending</span> : '—'}</td>
                    <td role="cell" data-label="Grade">{a.grading ? <span className={'grade-pill ' + gradePresentation(a.grading).className}>{a.grading.grade} · {a.grading.percent}% · {gradePresentation(a.grading).label}</span> : '—'}</td>
                    <td role="cell" data-label="Status">
                      <span className={'badge ' + status.replace(' ', '-').toLowerCase()}>
                        {status}
                      </span>
                    </td>
                    <td role="cell" data-label="Reason">{done && status === 'Auto-submitted' ? a.reason : '-'}</td>
                    <td role="cell" data-label="Time taken">{timeTaken(a)}</td>
                    <td role="cell" data-label="Answers">{done && <button className="small secondary" onClick={() => reviewStudent(a)} aria-label={'View answers for ' + a.name}>View</button>}</td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      )}

      {review && (
        <section className="grade-status">
          <div className="toolbar">
            <h3>{review.name} — answers</h3>
            <button className="small secondary" onClick={closeReview}>Close answers</button>
          </div>
          {review.error && <p className="error" role="alert">{review.error}</p>}
          {!review.review && !review.error && <p role="status">Loading answers...</p>}
          {review.grading && (
            <p>{review.grading.correct} Correct · {review.grading.wrong} Wrong · {review.grading.unanswered} Unanswered</p>
          )}
          {review.review && <AnswerReview answers={review.review} />}
        </section>
      )}

      <h3>Question analysis</h3>
      {graded.length === 0 ? (
        <p>Analysis will appear after attempts are graded.</p>
      ) : (
        data.analysis.map((q, i) => {
          const percent = Math.round((q.correctCount / graded.length) * 100)
          return (
            <div className="analysis-row" key={q.id}>
              <div className="analysis-text">
                {i + 1}. {q.text}
              </div>
              <div className="bar">
                <div className="bar-fill" style={{ width: percent + '%' }}></div>
              </div>
              <div className="analysis-percent">
                {percent}% ({q.correctCount}/{graded.length})
              </div>
            </div>
          )
        })
      )}

      <button className="secondary" onClick={() => navigate('/teacher/dashboard')}>
        Back to dashboard
      </button>
    </div>
  )
}

export default ResultsPage