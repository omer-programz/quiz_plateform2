import { useEffect, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { api } from '../api'
import { createHistoryCode, normalizeHistoryCode, validHistoryCode } from '../studentHistory'
import AnswerReview from './AnswerReview'
import './results.css'
import { gradePresentation } from '../gradePresentation'
import QuizoraObject from './QuizoraObject'

export default function AttemptResult({ result: initialResult, token }) {
  const { code } = useParams()
  const storageKey = 'attempt-' + code
  const [privateCode, setPrivateCode] = useState(() => sessionStorage.getItem(storageKey + '-history') || '')
  const [legacyCode, setLegacyCode] = useState('')
  const [linked, setLinked] = useState(false)
  const [linking, setLinking] = useState(false)
  const [refreshedResult, setRefreshedResult] = useState(null)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  const result = refreshedResult ?? initialResult
  const cancelled = result.status === 'cancelled'
  const presentation = gradePresentation(result.grading)
  const autoSubmitted = !cancelled && !['Submitted by student', 'Finished by teacher'].includes(result.reason)

  useEffect(() => {
    if (!token || cancelled) return
    let active = true
    const timer = setInterval(async () => {
      try {
        const next = await api('/attempts/me', { token })
        if (active) setRefreshedResult(next)
      } catch (failure) {
        if (failure.status === 401 || failure.status === 404) clearInterval(timer)
      }
    }, 10000)
    return () => { active = false; clearInterval(timer) }
  }, [token, cancelled])

  async function linkHistory() {
    setLinking(true); setError('')
    try {
      const value = legacyCode.trim() ? normalizeHistoryCode(legacyCode) : createHistoryCode()
      if (!validHistoryCode(value)) throw new Error('Enter a valid private results code')
      await api('/attempts/history/link', { method: 'POST', token, body: { historyCode: value } })
      sessionStorage.setItem(storageKey + '-history', value)
      setPrivateCode(value); setLinked(true)
    } catch (failure) { setError(failure.message) }
    finally { setLinking(false) }
  }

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
          <p>Your teacher has not released results. This page checks for updates automatically.</p>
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
      {!cancelled && token && (
        <button className="secondary" onClick={refreshGrade} disabled={loading}>{loading ? 'Refreshing…' : 'Refresh result'}</button>
      )}
      {!cancelled && <section className="history-access">
        <h3>Keep your results</h3>
        {privateCode && (result.historyLinked || linked) ? <details><summary>Reveal private results code</summary><code className="history-code">{privateCode}</code><p>Save this code securely and reuse it with your roll number for future quizzes.</p></details>
          : !result.historyLinked && !linked && token ? <><label htmlFor="legacy-code">Link this submission to your private code (optional)</label><input id="legacy-code" type="password" autoComplete="off" maxLength={32} value={legacyCode} onChange={e => setLegacyCode(e.target.value)} placeholder="Leave blank to generate a code" /><button className="secondary" disabled={linking} onClick={linkHistory}>{linking ? 'Linking…' : 'Link submission'}</button></>
          : <p>Use the private code you saved when joining.</p>}
        <Link className="link" to="/student/results">My results and past submissions</Link>
      </section>}
      <Link className="link" to="/">Back to home</Link>
    </div>
  )
}
