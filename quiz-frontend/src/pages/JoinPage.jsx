import { useState } from 'react'
import { useNavigate, Link } from 'react-router-dom'
import { api } from '../api'

function JoinPage() {
  const [code, setCode] = useState('')
  const [name, setName] = useState('')
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(false)
  const navigate = useNavigate()

  async function handleJoin(event) {
    event.preventDefault()
    if (code.length !== 6) {
      setError('Join code must be 6 digits')
      return
    }
    const cleanName = name.trim().replace(/\s+/g, ' ')
    if (cleanName.length < 3) {
      setError('Name must be at least 3 letters')
      return
    }

    setError('')
    setLoading(true)
    try {
      const attemptKey = 'attempt-' + code
      const savedName = sessionStorage.getItem(attemptKey + '-name')
      if (savedName && savedName !== cleanName.toLowerCase()) {
        sessionStorage.removeItem(attemptKey)
        sessionStorage.removeItem(attemptKey + '-name')
      }
      if (!sessionStorage.getItem(attemptKey)) await api('/sessions/' + code)
      navigate('/quiz/' + code, { state: { name: cleanName } })
    } catch (err) {
      setError(err.message)
    } finally {
      setLoading(false)
    }
  }

  return (
    <main className="join-landing">
      <section className="landing-hero" aria-labelledby="welcome-title">
        <div className="landing-brand">Live Quiz</div>
        <div className="landing-art" aria-hidden="true"><div className="landing-mark">Q</div></div>
        <h1 id="welcome-title">Live Quiz Platform</h1>
        <p>Join a classroom quiz or create one for your students.</p>
        <button className="landing-start" type="button" onClick={() => document.getElementById('join-code')?.focus()}>Get started</button>
      </section>
      <div className="join-card">
      <h2>Join a quiz</h2>
      <p>Enter the join code to start</p>

      <form onSubmit={handleJoin}>
        <label className="join-label" htmlFor="join-code">Quiz code</label>
        <input
          id="join-code"
          className="join-code-input"
          type="text"
          inputMode="numeric"
          aria-label="Join code"
          placeholder="Join code (6 digits)"
          maxLength={6}
          value={code}
          onChange={(e) => setCode(e.target.value.replace(/\D/g, ''))}
        />
        <label className="join-label" htmlFor="student-name">Your name</label>
        <input
          id="student-name"
          type="text"
          aria-label="Your name"
          placeholder="Your name"
          maxLength={50}
          value={name}
          onChange={(e) => setName(e.target.value.replace(/[^\p{L}\s]/gu, ''))}
        />

        {error && <p className="error">{error}</p>}

        <button type="submit" disabled={loading}>
          {loading ? 'Checking...' : 'Join Quiz'}
        </button>
      </form>

      <Link className="link" to="/teacher/login">I am a teacher</Link>
      </div>
    </main>
  )
}

export default JoinPage