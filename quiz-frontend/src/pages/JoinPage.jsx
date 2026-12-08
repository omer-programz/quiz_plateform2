import { useEffect, useRef, useState } from 'react'
import { useNavigate, Link } from 'react-router-dom'
import { api } from '../api'
import EntryNavigation from './EntryNavigation'

function JoinPage() {
  const [code, setCode] = useState('')
  const [rollNumber, setRollNumber] = useState('')
  const [name, setName] = useState('')
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(false)
  const [showSplash, setShowSplash] = useState(true)
  const codeInput = useRef(null)
  const joinCard = useRef(null)
  const navigate = useNavigate()

  useEffect(() => {
    if (!showSplash) return
    const finish = () => {
      setShowSplash(false)
    }
    if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) {
      finish()
      return
    }
    const timeout = window.setTimeout(finish, 720)
    return () => window.clearTimeout(timeout)
  }, [showSplash])

  useEffect(() => {
    if (!('IntersectionObserver' in window) || !joinCard.current) return
    const observer = new IntersectionObserver(([entry]) => {
      if (!entry.isIntersecting) return
      entry.target.classList.add('join-reveal')
      observer.disconnect()
    }, { threshold: 0.15 })
    observer.observe(joinCard.current)
    return () => observer.disconnect()
  }, [])

  function focusJoinCode() {
    const input = codeInput.current
    if (!input) return
    const reduceMotion = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
    input.focus({ preventScroll: true })
    input.scrollIntoView({ behavior: reduceMotion ? 'instant' : 'smooth', block: 'nearest' })
  }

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

    const roll = rollNumber.trim().toUpperCase()
    if (!/^[A-Z0-9][A-Z0-9._/-]{0,39}$/.test(roll)) {
      setError('Enter a valid roll number')
      return
    }
    setError('')
    setLoading(true)
    try {
      const attemptKey = 'attempt-' + code
      const savedName = sessionStorage.getItem(attemptKey + '-name')
      const savedRoll = sessionStorage.getItem(attemptKey + '-roll')
      if (savedName !== cleanName.toLowerCase() || savedRoll !== roll) {
        sessionStorage.removeItem(attemptKey)
        sessionStorage.removeItem(attemptKey + '-name')
        sessionStorage.removeItem(attemptKey + '-roll')
      }
      if (!sessionStorage.getItem(attemptKey)) await api('/sessions/' + code)
      navigate('/quiz/' + code, { state: { name: cleanName, rollNumber: roll } })
    } catch (err) {
      setError(err.message)
    } finally {
      setLoading(false)
    }
  }

  return (
    <main className="join-landing">
      {showSplash && (
        <div className="quiz-splash" aria-hidden="true">
          <div className="quiz-splash-content">
            <div className="quiz-splash-mark">Q</div>
            <span>Live Quiz Platform</span>
          </div>
        </div>
      )}
      <section className="landing-hero" aria-labelledby="welcome-title">
        <div className="landing-brand">Live Quiz</div>
        <div className="landing-art" aria-hidden="true">
          <div className="landing-mark">Q</div>
          <span className="landing-satellite" />
        </div>
        <h1 id="welcome-title">Live Quiz Platform</h1>
        <p>Join a classroom quiz or create one for your students.</p>
        <button className="landing-start" type="button" onClick={focusJoinCode}>Get started</button>
      </section>
      <section className="join-card landing-form" ref={joinCard} aria-labelledby="join-title">
        <h2 id="join-title">Join a quiz</h2>
        <p>Enter the join code to start</p>

        <form onSubmit={handleJoin}>
          <label className="join-label" htmlFor="join-code">Quiz code</label>
          <input
            id="join-code"
            ref={codeInput}
            autoComplete="off"
            enterKeyHint="next"
            className="join-code-input"
            type="text"
            inputMode="numeric"
            aria-label="Join code"
            placeholder="000000"
            maxLength={6}
            value={code}
            onChange={(e) => setCode(e.target.value.replace(/\D/g, ''))}
          />
          <label className="join-label" htmlFor="student-name">Your name</label>
          <input
            id="student-name"
            autoComplete="name"
            autoCapitalize="words"
            enterKeyHint="next"
            type="text"
            aria-label="Your name"
            placeholder="Your name"
            maxLength={50}
            value={name}
            onChange={(e) => setName(e.target.value.replace(/[^\p{L}\s]/gu, ''))}
          />

          <label className="join-label" htmlFor="roll-number">Roll number</label>
          <input
            id="roll-number"
            autoComplete="off"
            autoCapitalize="characters"
            spellCheck={false}
            enterKeyHint="go"
            placeholder="e.g. CS-024"
            maxLength={40}
            value={rollNumber}
            onChange={(event) => setRollNumber(event.target.value)}
          />
          {error && <p className="error" role="alert">{error}</p>}

          <button type="submit" disabled={loading}>
            {loading ? 'Checking...' : 'Join Quiz'}
          </button>
        </form>

        <Link className="link" to="/teacher/login">I am a teacher</Link>
      </section>
      <EntryNavigation />
    </main>
  )
}

export default JoinPage
