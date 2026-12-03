import { useState } from 'react'
import { Link } from 'react-router-dom'
import { api } from '../api'
import AnswerReview from './AnswerReview'
import './results.css'

export default function AttemptResult({ result: initialResult, token }) {
  const [refreshedResult, setRefreshedResult] = useState(null)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  const result = refreshedResult ?? initialResult
  const cancelled = result.status === 'cancelled'
  const autoSubmitted = !cancelled && !['Submitted by student', 'Finished by teacher'].includes(result.reason)

  async function refreshGrade() {
    setLoading(true)
    setError('')
    try {
      setRefreshedResult(await api('/attempts/me', { token }))
    } catch (err) {
      setError(err.message)
    } finally {
      setLoading(false)
    }
  }

  return (
    <div className={result.review ? 'join-card wide' : 'join-card'}>
      <h1>{cancelled ? 'Live Session Cancelled' : 'Quiz Submitted'}</h1>
      <p>{result.quizTitle}</p>
      {!cancelled && (
        result.grading ? (
          <>
            <div className="result-score">{result.score} / {result.total}</div>
            <p>{result.grading.percent}% · Grade {result.grading.grade}</p>
            <p>{result.grading.correct} Correct · {result.grading.wrong} Wrong · {result.grading.unanswered} Unanswered</p>
          </>
        ) : <p role="status">Waiting for teacher grading. Refresh your result after grades are published.</p>
      )}
      {autoSubmitted && <div className="warning">Auto-submitted: {result.reason}</div>}
      {result.review && (
        <section>
          <h3>Your answers</h3>
          <AnswerReview answers={result.review} />
        </section>
      )}
      {error && <p className="error" role="alert">{error}</p>}
      {!cancelled && token && (
        <button className="secondary" onClick={refreshGrade} disabled={loading}>
          {loading ? 'Refreshing...' : 'Refresh result'}
        </button>
      )}
      <Link className="link" to="/">Back to home</Link>
    </div>
  )
}
