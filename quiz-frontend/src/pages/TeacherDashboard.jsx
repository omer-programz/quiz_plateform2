import QuizClassDetails from './QuizClassDetails'
import { useCallback, useState, useEffect } from 'react'
import { useNavigate } from 'react-router-dom'
import { api, clearLogin } from '../api'
import QuizoraObject from './QuizoraObject'

function TeacherDashboard() {
  const navigate = useNavigate()
  const [quizzes, setQuizzes] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [busyId, setBusyId] = useState(null)
  const [search, setSearch] = useState('')

  const handleError = useCallback((failure) => {
    if (failure.status === 401) { clearLogin(); navigate('/teacher/login'); return }
    setError(failure.message)
  }, [navigate])

  const loadQuizzes = useCallback(async () => {
    try {
      const data = await api('/quizzes', { auth: true })
      setQuizzes(data.quizzes); setError('')
    } catch (failure) { handleError(failure) }
    finally { setLoading(false) }
  }, [handleError])

  useEffect(() => { Promise.resolve().then(loadQuizzes) }, [loadQuizzes])

  async function startSession(quiz) {
    if (quiz.mode === 'live' && quiz.joinCode) { navigate('/teacher/live/' + quiz.joinCode); return }
    setBusyId(quiz.id)
    try {
      const { code } = await api('/quizzes/' + quiz.id + '/session', { method: 'POST', auth: true })
      if (quiz.mode === 'live') navigate('/teacher/live/' + code)
      else await loadQuizzes()
    } catch (failure) { handleError(failure) }
    finally { setBusyId(null) }
  }

  async function deleteQuiz(id) {
    if (!window.confirm('Delete this assessment and all its attempts?')) return
    setBusyId(id)
    try { await api('/quizzes/' + id, { method: 'DELETE', auth: true }); await loadQuizzes() }
    catch (failure) { handleError(failure) }
    finally { setBusyId(null) }
  }

  const visibleQuizzes = quizzes.filter((quiz) => (
    (quiz.title + ' ' + (quiz.department || '') + ' ' + (quiz.classSection || '')).toLowerCase().includes(search.toLowerCase())
  ))
  const liveCount = quizzes.filter((quiz) => quiz.mode === 'live').length
  const openCount = quizzes.filter((quiz) => quiz.joinCode).length
  const totalQuestions = quizzes.reduce((sum, quiz) => sum + quiz.questionCount, 0)

  return (
    <main className="join-card wide dashboard-studio">
      <header className="dashboard-heading">
        <div><span className="eyebrow">YOUR TEACHING SPACE</span><h1>Assessment overview</h1><p>Plan, publish and review classroom assessments from one place.</p></div>
        <button onClick={() => navigate('/teacher/quiz/new')}>＋ Create assessment</button>
      </header>
      <section className="quizora-dashboard-hero" aria-label="Quizora assessment studio">
        <div className="quizora-dashboard-copy">
          <span className="hero-eyebrow">QUIZORA · ASSESSMENT STUDIO</span>
          <h2>Make every assessment count.</h2>
          <p>Create engaging quizzes, keep students on track, and turn classroom results into meaningful progress.</p>
          <div className="hero-feature-pills"><span>✦ Flexible question types</span><span>◷ Smart timing</span><span>↗ Clear insights</span></div>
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
        <div className="dashboard-stat"><span className="stat-icon">▦</span><strong>{quizzes.length}</strong><span>Total assessments</span></div>
        <div className="dashboard-stat"><span className="stat-icon">◉</span><strong>{liveCount}</strong><span>Live assessments</span></div>
        <div className="dashboard-stat"><span className="stat-icon">⌁</span><strong>{openCount}</strong><span>Active join codes</span></div>
        <div className="dashboard-stat"><span className="stat-icon">☷</span><strong>{totalQuestions}</strong><span>Questions created</span></div>
      </section>
      <section className="dashboard-list-section">
        <div className="question-list-head"><div><h2>Your assessments</h2><p>Manage existing quizzes or open a new classroom session.</p></div><span>{quizzes.length} total</span></div>
        <label className="dashboard-search"><span>⌕</span><input type="search" placeholder="Search by title, department or class…" value={search} onChange={(event) => setSearch(event.target.value)} /></label>
        {loading && <p role="status">Loading your assessments…</p>}
        {error && <p className="error" role="alert">{error}</p>}
        {!loading && !error && visibleQuizzes.length === 0 && (
          <div className="empty-questions"><span>＋</span><strong>{quizzes.length ? 'No matching assessments' : 'Your workspace is ready'}</strong><small>{quizzes.length ? 'Try another search term.' : 'Create your first assessment to get started.'}</small></div>
        )}
        {visibleQuizzes.map((quiz) => (
          <article className="q-item dashboard-quiz-card" key={quiz.id}>
            <div className="dashboard-quiz-icon">{quiz.mode === 'live' ? '◉' : '▤'}</div>
            <div className="dashboard-quiz-copy">
              <div className="question-list-tags"><span>{quiz.mode === 'live' ? 'LIVE CLASS' : 'SELF-PACED EXAM'}</span><span>{quiz.gradingMode === 'evaluation' ? 'TEACHER GRADED' : 'AUTO GRADING'}</span></div>
              <strong>{quiz.title}</strong>
              <QuizClassDetails quiz={quiz} />
              <small>{quiz.questionCount} questions · {quiz.totalMarks ?? quiz.questionCount} marks · {quiz.durationSeconds ? Math.ceil(quiz.durationSeconds / 60) + ' min' : 'Flexible duration'}</small>
              {quiz.opensAt && <small>{new Date(quiz.opensAt).toLocaleString()} – {new Date(quiz.closesAt).toLocaleString()}</small>}
              {quiz.joinCode && <div className="dashboard-code-row">Join code <span className="code-badge">{quiz.joinCode}</span></div>}
            </div>
            <div className="q-actions dashboard-quiz-actions">
              <button className="small" disabled={busyId === quiz.id} onClick={() => startSession(quiz)}>
                {busyId === quiz.id ? 'Opening…' : quiz.mode === 'live' ? (quiz.joinCode ? 'Open live room' : 'Start live room') : (quiz.joinCode ? 'New join code' : 'Start session')}
              </button>
              <button className="small secondary" onClick={() => navigate('/teacher/results/' + quiz.id)}>Results</button>
              {quiz.canEdit && <button className="small secondary" onClick={() => navigate('/teacher/quiz/' + quiz.id + '/edit')}>Edit</button>}
              <button className="small remove" disabled={busyId === quiz.id} onClick={() => deleteQuiz(quiz.id)}>Delete</button>
            </div>
          </article>
        ))}
      </section>
    </main>
  )
}

export default TeacherDashboard
