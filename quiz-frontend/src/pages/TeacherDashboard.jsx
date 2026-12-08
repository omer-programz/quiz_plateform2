import QuizClassDetails from './QuizClassDetails'
import { useCallback, useState, useEffect } from 'react'
import { useNavigate } from 'react-router-dom'
import { useSelector } from 'react-redux'
import { api, clearLogin } from '../api'

function TeacherDashboard() {
  const navigate = useNavigate()
  const user = useSelector((state) => state.auth.user)
  const [quizzes, setQuizzes] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [busyId, setBusyId] = useState(null)

  const handleError = useCallback((err) => {
    if (err.status === 401) {
      clearLogin()
      navigate('/teacher/login')
      return
    }
    setError(err.message)
  }, [navigate])

  const loadQuizzes = useCallback(async () => {
    try {
      const data = await api('/quizzes', { auth: true })
      setQuizzes(data.quizzes)
      setError('')
    } catch (err) {
      handleError(err)
    } finally {
      setLoading(false)
    }
  }, [handleError])

  useEffect(() => {
    Promise.resolve().then(loadQuizzes)
  }, [loadQuizzes])

  async function startSession(quiz) {
    if (quiz.mode === 'live' && quiz.joinCode) {
      navigate('/teacher/live/' + quiz.joinCode)
      return
    }
    setBusyId(quiz.id)
    try {
      const { code } = await api('/quizzes/' + quiz.id + '/session', { method: 'POST', auth: true })
      if (quiz.mode === 'live') navigate('/teacher/live/' + code)
      else await loadQuizzes()
    } catch (err) {
      handleError(err)
    } finally {
      setBusyId(null)
    }
  }

  async function deleteQuiz(id) {
    if (!window.confirm('Delete this quiz and all its data?')) return
    setBusyId(id)
    try {
      await api('/quizzes/' + id, { method: 'DELETE', auth: true })
      await loadQuizzes()
    } catch (err) {
      handleError(err)
    } finally {
      setBusyId(null)
    }
  }

  function logout() {
    clearLogin()
    navigate('/teacher/login')
  }

  return (
    <div className="join-card wide">
      <h1>Teacher Dashboard</h1>
      {user && <p className="hint">Logged in as {user.name}</p>}

      {!loading && !error && (
        <div className="dashboard-summary" aria-label="Quiz overview">
          <div className="dashboard-stat"><strong>{quizzes.length}</strong><span>Total quizzes</span></div>
          <div className="dashboard-stat"><strong>{quizzes.filter((quiz) => quiz.mode === 'live').length}</strong><span>Live quizzes</span></div>
          <div className="dashboard-stat"><strong>{quizzes.filter((quiz) => quiz.joinCode).length}</strong><span>Open codes</span></div>
        </div>
      )}
      <button onClick={() => navigate('/teacher/quiz/new')}>
        + Create New Quiz
      </button>

      <h3>Your quizzes ({quizzes.length})</h3>
      {loading && <p>Loading...</p>}
      {error && <p className="error">{error}</p>}
      {!loading && quizzes.length === 0 && (
        <p>No quizzes yet. Create your first one!</p>
      )}

      {quizzes.map((quiz) => (
        <div className="q-item" key={quiz.id}>
          <div>
            <strong>{quiz.title}</strong>
            <QuizClassDetails quiz={quiz} />
            {quiz.opensAt && (
              <div className="q-answer">
                {new Date(quiz.opensAt).toLocaleString()} – {new Date(quiz.closesAt).toLocaleString()}
              </div>
            )}
            <div className="q-answer">
              {quiz.questionCount} questions,{' '}
              {quiz.mode === 'live' ? 'Live' : 'Exam'} mode
            </div>
            {quiz.joinCode && (
              <div className="q-answer">
                Join code: <span className="code-badge">{quiz.joinCode}</span>
              </div>
            )}
          </div>
          <div className="q-actions">
            <button
              className="small"
              disabled={busyId === quiz.id}
              onClick={() => startSession(quiz)}
            >
              {quiz.mode === 'live' ? (quiz.joinCode ? 'Open Live Session' : 'Open Live Lobby') : (quiz.joinCode ? 'New Code' : 'Start Session')}
            </button>
            <button
              className="small"
              onClick={() => navigate('/teacher/results/' + quiz.id)}
            >
              Results
            </button>
            {quiz.canEdit && (
              <button className="small" onClick={() => navigate('/teacher/quiz/' + quiz.id + '/edit')}>Edit</button>
            )}
            <button
              className="small remove"
              disabled={busyId === quiz.id}
              onClick={() => deleteQuiz(quiz.id)}
            >
              Delete
            </button>
          </div>
        </div>
      ))}

      {user?.role === 'admin' && (
        <button className="secondary" onClick={() => navigate('/admin')}>Admin panel</button>
      )}
      <button className="secondary" onClick={logout}>
        Logout
      </button>
    </div>
  )
}

export default TeacherDashboard