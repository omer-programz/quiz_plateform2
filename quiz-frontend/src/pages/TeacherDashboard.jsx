import { useCallback, useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { api, clearLogin } from '../api'
import QuizClassDetails from './QuizClassDetails'
import QuizoraObject from './QuizoraObject'

const EMPTY_SUMMARY = {
  totalAssessments: 0,
  liveAssessments: 0,
  activeJoinCodes: 0,
  questionsCreated: 0,
}

function TeacherDashboard() {
  const navigate = useNavigate()
  const [quizzes, setQuizzes] = useState([])
  const [summary, setSummary] = useState(EMPTY_SUMMARY)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [busyId, setBusyId] = useState(null)
  const [search, setSearch] = useState('')
  const [archivedOnly, setArchivedOnly] = useState(false)

  const handleError = useCallback((failure) => {
    if (failure.status === 401) {
      clearLogin()
      navigate('/teacher/login')
      return
    }
    setError(failure.message || 'Unable to load your assessments.')
  }, [navigate])

  const loadQuizzes = useCallback(async (signal) => {
    if (!signal?.aborted) {
      setLoading(true)
      setError('')
    }

    try {
      const params = new URLSearchParams()
      if (search.trim()) params.set('search', search.trim())
      if (archivedOnly) params.set('archived', 'true')
      const query = params.toString() ? '?' + params.toString() : ''
      const data = await api('/quizzes' + query, { auth: true, signal })
      if (signal?.aborted) return

      const nextQuizzes = Array.isArray(data.quizzes) ? data.quizzes : []
      setQuizzes(nextQuizzes)
      setSummary({ ...EMPTY_SUMMARY, ...(data.summary || {}) })
    } catch (failure) {
      if (signal?.aborted) return
      handleError(failure)
    } finally {
      if (!signal?.aborted) setLoading(false)
    }
  }, [handleError, search, archivedOnly])

  useEffect(() => {
    const controller = new AbortController()
    const timer = window.setTimeout(() => {
      loadQuizzes(controller.signal)
    }, search.trim() ? 250 : 0)

    return () => {
      window.clearTimeout(timer)
      controller.abort()
    }
  }, [loadQuizzes, search])

  async function startSession(quiz) {
    if (quiz.mode === 'live' && quiz.joinCode) {
      navigate('/teacher/live/' + quiz.joinCode)
      return
    }
    if (quiz.mode === 'exam' && quiz.joinCode && !window.confirm(
      'Create a new join code? The current code will stop working for new students.',
    )) return

    setBusyId(quiz.id)
    try {
      const { code } = await api('/quizzes/' + quiz.id + '/session', { method: 'POST', auth: true })
      if (quiz.mode === 'live') navigate('/teacher/live/' + code)
      else await loadQuizzes()
    } catch (failure) {
      handleError(failure)
    } finally {
      setBusyId(null)
    }
  }

  async function closeSession(quiz) {
    const confirmed = window.confirm(
      'Close this join code? New students will no longer be able to join. Students who have already started can finish their exam.',
    )
    if (!confirmed) return

    setBusyId(quiz.id)
    try {
      await api('/quizzes/' + quiz.id + '/session/close', { method: 'POST', auth: true })
      await loadQuizzes()
    } catch (failure) {
      handleError(failure)
    } finally {
      setBusyId(null)
    }
  }

  async function archiveQuiz(quiz) {
    if (!window.confirm('Archive this assessment? It will disappear from active assessments, but all student submissions and grades will be preserved.')) return
    setBusyId(quiz.id)
    try { await api('/quizzes/' + quiz.id, { method: 'DELETE', auth: true }); await loadQuizzes() }
    catch (failure) { handleError(failure) }
    finally { setBusyId(null) }
  }

  async function restoreQuiz(quiz) {
    setBusyId(quiz.id)
    try { await api('/quizzes/' + quiz.id + '/restore', { method: 'PATCH', auth: true }); await loadQuizzes() }
    catch (failure) { handleError(failure) }
    finally { setBusyId(null) }
  }

  async function duplicateQuiz(quiz) {
    setBusyId(quiz.id)
    try {
      const { quiz: copy } = await api('/quizzes/' + quiz.id + '/duplicate', { method: 'POST', auth: true })
      navigate('/teacher/quiz/' + copy.id + '/edit')
    } catch (failure) { handleError(failure) }
    finally { setBusyId(null) }
  }

  async function deletePermanently(quiz) {
    if (!window.confirm('Permanently delete this archived assessment? This cannot be undone.')) return
    setBusyId(quiz.id)
    try { await api('/quizzes/' + quiz.id + '/permanent', { method: 'DELETE', auth: true }); await loadQuizzes() }
    catch (failure) { handleError(failure) }
    finally { setBusyId(null) }
  }

  const isSearching = Boolean(search.trim())

  return (
    <main className="join-card wide dashboard-studio">
      <header className="dashboard-heading">
        <div>
          <span className="eyebrow">YOUR TEACHING SPACE</span>
          <h1>{archivedOnly ? 'Archived assessments' : 'Assessment overview'}</h1>
          <p>{archivedOnly ? 'Restore archived assessments or permanently remove unused ones.' : 'Plan, publish and review classroom assessments from one place.'}</p>
        </div>
        <div className="toolbar">
          <button type="button" className="secondary" onClick={() => setArchivedOnly(value => !value)}>{archivedOnly ? 'View active assessments' : 'View archived (' + (summary.archivedAssessments || 0) + ')'}</button>
          {!archivedOnly && <button type="button" onClick={() => navigate('/teacher/quiz/new')}>＋ Create assessment</button>}
        </div>
      </header>

      <section className="quizora-dashboard-hero" aria-label="Quizora assessment studio">
        <div className="quizora-dashboard-copy">
          <span className="hero-eyebrow">QUIZORA · ASSESSMENT STUDIO</span>
          <h2>Make every assessment count.</h2>
          <p>Create engaging quizzes, keep students on track, and turn classroom results into meaningful progress.</p>
          <div className="hero-feature-pills">
            <button type="button" onClick={() => navigate('/teacher/quiz/new#question-text')}>✦ Flexible question types</button>
            <button type="button" onClick={() => navigate('/teacher/quiz/new#quiz-timing')}>◷ Smart timing</button>
            <button type="button" onClick={() => navigate('/teacher/insights')}>↗ Clear insights</button>
          </div>
        </div>
        <div className="quizora-hero-art" aria-hidden="true">
          <span className="hero-orbit hero-orbit-one" />
          <span className="hero-orbit hero-orbit-two" />
          <QuizoraObject kind="graduation" />
          <span className="hero-float-chip hero-float-chip-one">+12% <small>class progress</small></span>
          <span className="hero-float-chip hero-float-chip-two">✦ Ready to learn</span>
        </div>
      </section>

      <section className="dashboard-summary" aria-label="Assessment overview">
        <div className="dashboard-stat">
          <span className="stat-icon">▦</span>
          <strong>{summary.totalAssessments}</strong>
          <span>Total assessments</span>
        </div>
        <div className="dashboard-stat">
          <span className="stat-icon">◉</span>
          <strong>{summary.liveAssessments}</strong>
          <span>Live assessments</span>
        </div>
        <div className="dashboard-stat">
          <span className="stat-icon">⌁</span>
          <strong>{summary.activeJoinCodes}</strong>
          <span>Active join codes</span>
        </div>
        <div className="dashboard-stat">
          <span className="stat-icon">☷</span>
          <strong>{summary.questionsCreated}</strong>
          <span>Questions created</span>
        </div>
      </section>

      <section className="dashboard-list-section" aria-labelledby="assessment-list-title">
        <div className="question-list-head">
          <div>
            <h2 id="assessment-list-title">{archivedOnly ? 'Archived assessments' : 'Your assessments'}</h2>
            <p>{archivedOnly ? 'Archived records remain available for review and restoration.' : 'Manage existing quizzes, duplicate a template or open a classroom session.'}</p>
          </div>
          <span aria-live="polite">
            {isSearching ? `${quizzes.length} matching` : archivedOnly ? `${quizzes.length} archived` : `${summary.totalAssessments} total`}
          </span>
        </div>

        <label className="dashboard-search">
          <span aria-hidden="true">
            <svg viewBox="0 0 24 24" fill="none">
              <circle cx="10.8" cy="10.8" r="6.8" />
              <path d="m16 16 4.2 4.2" />
            </svg>
          </span>
          <input
            type="search"
            aria-label="Search assessments"
            placeholder="Search by title, department or class…"
            value={search}
            onChange={(event) => setSearch(event.target.value)}
          />
          {search && (
            <button
              className="dashboard-search-clear"
              type="button"
              aria-label="Clear search"
              onClick={() => setSearch('')}
            >
              ×
            </button>
          )}
        </label>

        {loading && (
          <div className="dashboard-list-loading" role="status">
            <span className="dashboard-loading-dot" />
            Loading your assessments…
          </div>
        )}

        {!loading && error && (
          <div className="dashboard-list-error" role="alert">
            <div><strong>We couldn't load your assessments.</strong><small>{error}</small></div>
            <button className="small secondary" type="button" onClick={() => loadQuizzes()}>Try again</button>
          </div>
        )}

        {!loading && !error && quizzes.length === 0 && (
          <div className="empty-questions">
            <span aria-hidden="true">
              {isSearching ? (
                <svg viewBox="0 0 24 24" fill="none">
                  <circle cx="10.8" cy="10.8" r="6.8" />
                  <path d="m16 16 4.2 4.2" />
                </svg>
              ) : '＋'}
            </span>
            <strong>{isSearching ? 'No matching assessments' : 'Your workspace is ready'}</strong>
            <small>
              {isSearching
                ? `No assessments match “${search.trim()}”. Try another search or clear the filter.`
                : 'Create your first assessment to get started. Your saved assessments will appear here.'}
            </small>
            {isSearching ? (
              <button className="small secondary" type="button" onClick={() => setSearch('')}>Clear search</button>
            ) : (
              <button className="small" type="button" onClick={() => navigate('/teacher/quiz/new')}>
                ＋ Create your first assessment
              </button>
            )}
          </div>
        )}

        {!loading && !error && quizzes.map((quiz) => (
          <article className="q-item dashboard-quiz-card" key={quiz.id}>
            <div className="dashboard-quiz-icon">{quiz.mode === 'live' ? '◉' : '▤'}</div>
            <div className="dashboard-quiz-copy">
              <div className="question-list-tags">
                <span>{quiz.mode === 'live' ? 'LIVE CLASS' : 'SELF-PACED EXAM'}</span>
                <span>{quiz.gradingMode === 'evaluation' ? 'TEACHER GRADED' : 'AUTO GRADING'}</span>
                <span className={quiz.archivedAt ? 'assessment-state' : quiz.joinCode ? 'assessment-state open' : 'assessment-state'}>
                  {quiz.archivedAt ? 'ARCHIVED' : quiz.joinCode ? 'JOIN CODE OPEN' : 'DRAFT'}
                </span>
              </div>
              <strong>{quiz.title}</strong>
              <QuizClassDetails quiz={quiz} />
              <small>
                {quiz.questionCount} questions · {quiz.totalMarks ?? quiz.questionCount} marks · {quiz.attemptCount || 0} submissions ·{' '}
                {quiz.durationSeconds ? Math.ceil(quiz.durationSeconds / 60) + ' min' : 'Flexible duration'}
              </small>
              {quiz.opensAt && quiz.closesAt && (
                <small>{new Date(quiz.opensAt).toLocaleString()} – {new Date(quiz.closesAt).toLocaleString()}</small>
              )}
              {quiz.joinCode && (
                <div className="dashboard-code-row">
                  Join code <span className="code-badge">{quiz.joinCode}</span>
                </div>
              )}
            </div>
            <div className="q-actions dashboard-quiz-actions">
              {!quiz.archivedAt && <>
                <button className="small" type="button" disabled={busyId === quiz.id} onClick={() => startSession(quiz)}>
                  {busyId === quiz.id ? 'Please wait…' : quiz.mode === 'live' ? (quiz.joinCode ? 'Open live room' : 'Start live room') : (quiz.joinCode ? 'New join code' : 'Open join code')}
                </button>
                {quiz.mode === 'exam' && quiz.joinCode && <button className="small secondary" type="button" disabled={busyId === quiz.id} onClick={() => closeSession(quiz)}>Close join code</button>}
              </>}
              <button className="small secondary" type="button" onClick={() => navigate('/teacher/results/' + quiz.id)}>Submissions / results</button>
              <button className="small secondary" type="button" disabled={Boolean(quiz.archivedAt)} onClick={() => navigate(quiz.canEdit ? '/teacher/quiz/' + quiz.id + '/edit' : '/teacher/quiz/' + quiz.id + '/settings')}>{quiz.archivedAt ? 'Restore to edit' : 'Edit'}</button>
              <button className="small secondary" type="button" disabled={busyId === quiz.id} onClick={() => duplicateQuiz(quiz)}>Duplicate</button>
              {quiz.archivedAt
                ? <><button className="small" type="button" disabled={busyId === quiz.id} onClick={() => restoreQuiz(quiz)}>Restore</button>{quiz.attemptCount === 0 && <button className="small remove" type="button" disabled={busyId === quiz.id} onClick={() => deletePermanently(quiz)}>Delete permanently</button>}</>
                : <button className="small remove" type="button" disabled={busyId === quiz.id} onClick={() => archiveQuiz(quiz)}>Archive</button>}
            </div>
          </article>
        ))}
      </section>
    </main>
  )
}

export default TeacherDashboard
