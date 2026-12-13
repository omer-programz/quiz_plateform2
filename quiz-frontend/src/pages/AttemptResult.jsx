import { useState } from 'react'
import { Link } from 'react-router-dom'
import { api } from '../api'
import AnswerReview from './AnswerReview'
import './results.css'
import { gradePresentation } from '../gradePresentation'
import QuizoraObject from './QuizoraObject'

export default function AttemptResult({ result: initialResult, token }) {
  const [refreshedResult, setRefreshedResult] = useState(null)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  const result = refreshedResult ?? initialResult
  const cancelled = result.status === 'cancelled'
  const presentation = gradePresentation(result.grading)
  const autoSubmitted = !cancelled && !['Submitted by student', 'Finished by teacher'].includes(result.reason)

  async function refreshGrade() {
    setLoading(true); setError('')
    try { setRefreshedResult(await api('/attempts/me', { token })) }
    catch (failure) { setError(failure.message) }
    finally { setLoading(false) }
  }

  return (
    <div className={result.review ? 'join-card wide student-result' : 'join-card student-result'}>
      <span className="eyebrow">ASSESSMENT / SUBMISSION</span>
      {!cancelled && <div className="submission-art"><QuizoraObject kind="trophy" /></div>}
      <div className="submission-icon">{cancelled ? '!' : '✓'}</div>
      <h1>{cancelled ? 'Live session cancelled' : 'Assessment submitted'}</h1>
      <p>{result.quizTitle}</p>
      {!cancelled && result.resultsHidden ? (
        <section className="hidden-result-panel">
          <strong>Your submission has been recorded.</strong>
          <p>Your teacher has chosen to keep results hidden. Contact your teacher if you need an update.</p>
        </section>
      ) : !cancelled && result.grading ? (
        <>
          <section className={'result-panel ' + presentation.className} aria-label="Quiz result">
            <div className="result-ring" style={{ '--score': Math.max(0, Math.min(100, Number(result.grading.percent) || 0)) + '%' }}>
              <div className="result-ring-inner"><div className="result-score">{result.grading.percent}%</div><small>Grade {result.grading.grade}</small></div>
            </div>
            <h2>{presentation.label}</h2>
            <p>{result.score} / {result.grading.totalMarks ?? result.total} marks</p>
          </section>
          <div className="result-metrics" aria-label="Answer breakdown">
            <div><strong>{result.grading.correct}</strong><span>Marks earned</span></div>
            <div><strong>{result.grading.wrong}</strong><span>Wrong</span></div>
            <div><strong>{result.grading.unanswered}</strong><span>Unanswered</span></div>
          </div>
        </>
      ) : !cancelled ? (
        <section className="hidden-result-panel">
          <strong>Submission received — grading in progress.</strong>
          <p>Your teacher will review written responses and publish your final result.</p>
        </section>
      ) : null}
      {autoSubmitted && <div className="warning">Auto-submitted: {result.reason}</div>}
      {result.review && <section><h3>Your answers</h3><AnswerReview answers={result.review} /></section>}
      {error && <p className="error" role="alert">{error}</p>}
      {!cancelled && !result.resultsHidden && token && (
        <button className="secondary" onClick={refreshGrade} disabled={loading}>{loading ? 'Refreshing…' : 'Refresh result'}</button>
      )}
      <Link className="link" to="/">Back to home</Link>
    </div>
  )
}
