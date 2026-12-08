import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { api, saveLogin } from '../api'
import EntryLayout from './EntryLayout'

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
      setError('Name must be at least 3 characters')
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
    <EntryLayout
      description="Create and host classroom quizzes."
      title={isRegister ? 'Create account' : 'Teacher login'}
      hint={isRegister ? 'Enter your details to register.' : 'Sign in to your teacher account.'}
    >
      <form onSubmit={handleSubmit}>
        {isRegister && (
          <>
          <label className="join-label" htmlFor="teacher-name">Your name</label>
          <input
            id="teacher-name"
            autoComplete="name"
            type="text"
            aria-label="Your name"
            placeholder="Your name"
            maxLength={50}
            value={name}
            onChange={(e) => setName(e.target.value)}
          />
          </>
        )}
        <label className="join-label" htmlFor="teacher-email">Email</label>
        <input
          id="teacher-email"
          type="email"
          aria-label="Email"
          autoComplete="email"
          placeholder="Email"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
        />
        <label className="join-label" htmlFor="teacher-password">Password</label>
        <input
          id="teacher-password"
          type="password"
          aria-label="Password"
          autoComplete={isRegister ? "new-password" : "current-password"}
          placeholder="Password"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
        />

        {error && <p className="error" role="alert">{error}</p>}

        <button type="submit" disabled={loading}>
          {loading ? 'Please wait...' : isRegister ? 'Register' : 'Login'}
        </button>
      </form>
      <button type="button" className="secondary" onClick={toggleMode} disabled={loading}>
        {isRegister ? 'I already have an account' : 'Create a new account'}
      </button>
    </EntryLayout>
  )
}

export default TeacherLogin
