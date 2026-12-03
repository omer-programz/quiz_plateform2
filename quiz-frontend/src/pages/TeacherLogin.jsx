import { useState } from 'react'
import { useNavigate, Link } from 'react-router-dom'
import { api, saveLogin } from '../api'

function TeacherLogin() {
  const navigate = useNavigate()
  const [isRegister, setIsRegister] = useState(false)
  const [name, setName] = useState('')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(false)

  async function handleSubmit(event) {
    event.preventDefault()
    if (isRegister && name.trim().length < 3) {
      setError('Name must be at least 3 letters')
      return
    }
    if (!email.includes('@')) {
      setError('Enter a valid email')
      return
    }
    if (password.length < 6) {
      setError('Password must be at least 6 characters')
      return
    }

    setError('')
    setLoading(true)
    try {
      const body = isRegister
        ? { name: name.trim(), email: email.trim(), password }
        : { email: email.trim(), password }
      const data = await api(isRegister ? '/auth/register' : '/auth/login', {
        method: 'POST',
        body,
      })
      saveLogin(data.token, data.user)
      navigate('/teacher/dashboard')
    } catch (err) {
      setError(err.message)
    } finally {
      setLoading(false)
    }
  }

  function toggleMode() {
    setIsRegister(!isRegister)
    setError('')
  }

  return (
    <div className="join-card">
      <h1>{isRegister ? 'Create Account' : 'Teacher Login'}</h1>
      <p>
        {isRegister
          ? 'Register to create and host quizzes'
          : 'Sign in to create and host quizzes'}
      </p>

      <form onSubmit={handleSubmit}>
        {isRegister && (
          <input
            type="text"
            aria-label="Your name"
            placeholder="Your name"
            maxLength={50}
            value={name}
            onChange={(e) => setName(e.target.value)}
          />
        )}
        <input
          type="email"
          aria-label="Email"
          autoComplete="email"
          placeholder="Email"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
        />
        <input
          type="password"
          aria-label="Password"
          autoComplete={isRegister ? "new-password" : "current-password"}
          placeholder="Password"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
        />

        {error && <p className="error">{error}</p>}

        <button type="submit" disabled={loading}>
          {loading ? 'Please wait...' : isRegister ? 'Register' : 'Login'}
        </button>
      </form>
      <button className="secondary" onClick={toggleMode}>
        {isRegister ? 'I already have an account' : 'Create a new account'}
      </button>

      <Link className="link" to="/">Back to join page</Link>
    </div>
  )
}

export default TeacherLogin