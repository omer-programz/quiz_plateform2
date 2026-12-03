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
    <div className="join-card">
      <h1>Live Quiz Platform</h1>
      <p>Enter the join code to start</p>

      <form onSubmit={handleJoin}>
        <input
          type="text"
          inputMode="numeric"
          aria-label="Join code"
          placeholder="Join code (6 digits)"
          maxLength={6}
          value={code}
          onChange={(e) => setCode(e.target.value.replace(/\D/g, ''))}
        />
        <input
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
  )
}

export default JoinPage