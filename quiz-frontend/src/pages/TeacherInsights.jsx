import { useEffect, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { api, clearLogin } from '../api'

export default function TeacherInsights() {
  const navigate = useNavigate()
  const [data, setData] = useState(null)
  const [error, setError] = useState('')
  useEffect(() => {
    const controller = new AbortController()
    api('/quizzes', { auth: true, signal: controller.signal }).then(result => {
      if (!controller.signal.aborted) setData(result)
    }).catch(failure => {
      if (controller.signal.aborted) return
      if (failure.status === 401) { clearLogin(); navigate('/teacher/login') }
      else setError(failure.message)
    })
    return () => controller.abort()
  }, [navigate])
  return <main className="join-card wide dashboard-studio">
    <header className="dashboard-heading"><div><span className="eyebrow">ASSESSMENT STUDIO / INSIGHTS</span><h1>Assessment insights</h1><p>Choose an assessment to review submissions, grades and classroom results.</p></div><Link className="link" to="/teacher/dashboard">Back to overview</Link></header>
    {error && <p className="error" role="alert">{error}</p>}
    {!data && !error && <p role="status">Loading your assessments…</p>}
    {data && <><div className="dashboard-summary"><div className="dashboard-stat"><strong>{data.summary.totalAssessments}</strong><span>Assessments</span></div><div className="dashboard-stat"><strong>{data.summary.questionsCreated}</strong><span>Questions</span></div><div className="dashboard-stat"><strong>{data.summary.activeJoinCodes}</strong><span>Active codes</span></div></div>
      <section className="history-list">{data.quizzes.length ? data.quizzes.map(quiz => <article className="history-record" key={quiz.id}><h3>{quiz.title}</h3><p>{quiz.department || 'General'} · {quiz.questionCount} questions · {quiz.totalMarks} marks</p><Link className="link" to={'/teacher/results/' + quiz.id}>Open results and analytics</Link></article>) : <p>Create an assessment to start collecting insights.</p>}</section></>}
  </main>
}
