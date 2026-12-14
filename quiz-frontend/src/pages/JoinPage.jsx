import { useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { api } from '../api'
import EntryLayout from './EntryLayout'
import { createHistoryCode, normalizeHistoryCode, validHistoryCode } from '../studentHistory'

function JoinPage() {
  const [code, setCode] = useState('')
  const [rollNumber, setRollNumber] = useState('')
  const [name, setName] = useState('')
  const [historyCode, setHistoryCode] = useState('')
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

    const roll = rollNumber.trim().toUpperCase()
    if (!/^[A-Z0-9][A-Z0-9._/-]{0,39}$/.test(roll)) {
      setError('Enter a valid roll number')
      return
    }
    if (historyCode.trim() && !validHistoryCode(historyCode)) {
      setError('Enter your 32-character private results code, or leave it blank for a new one.')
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
        sessionStorage.removeItem(attemptKey + '-history')
      }
      if (!sessionStorage.getItem(attemptKey)) await api('/sessions/' + code)
      navigate('/quiz/' + code, { state: { name: cleanName, rollNumber: roll, historyCode: normalizeHistoryCode(historyCode) || createHistoryCode() } })
    } catch (err) {
      setError(err.message)
    } finally {
      setLoading(false)
    }
  }

  return (
    <EntryLayout
      description="Take a classroom quiz."
      title="Join a quiz"
      hint="Enter the code shared by your teacher."
    >
      <form onSubmit={handleJoin}>
        <label className="join-label" htmlFor="join-code">Quiz code</label>
        <input
          id="join-code"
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
        <details className="history-optional"><summary>Already have a private results code?</summary>
          <label className="join-label" htmlFor="join-history-code">Private results code (optional)</label>
          <input id="join-history-code" type="password" autoComplete="off" spellCheck={false} maxLength={32} value={historyCode} onChange={e => setHistoryCode(e.target.value)} />
          <small>Reuse your code with the same roll number to keep all your results together. Leave blank to create a new code.</small>
        </details>
        {error && <p className="error" role="alert">{error}</p>}

        <button type="submit" disabled={loading}>
          {loading ? 'Checking...' : 'Join Quiz'}
        </button>
      </form>
      <Link className="link" to="/student/results">Already submitted? View my results</Link>
    </EntryLayout>
  )
}

export default JoinPage
