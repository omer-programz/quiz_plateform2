import { useEffect, useState } from 'react'
import EntryNavigation from './EntryNavigation'

export default function EntryLayout({ description, title, hint, children }) {
  const [showSplash, setShowSplash] = useState(true)

  useEffect(() => {
    const timer = window.setTimeout(() => setShowSplash(false), 720)
    return () => window.clearTimeout(timer)
  }, [])

  return (
    <main className="entry-layout">
      {showSplash && (
        <div className="quiz-splash" aria-hidden="true">
          <div className="quiz-splash-content">
            <div className="quiz-splash-mark">Q</div>
            <span>Live Quiz Platform</span>
          </div>
        </div>
      )}
      <header className="entry-welcome">
        <div>
          <h1>Live Quiz Platform</h1>
          <p>{description}</p>
        </div>
        <div className="entry-art" aria-hidden="true">
          <span className="entry-mark">Q</span>
        </div>
      </header>
      <section className="join-card entry-form" aria-labelledby="entry-title">
        <h2 id="entry-title">{title}</h2>
        <p>{hint}</p>
        {children}
      </section>
      <EntryNavigation />
    </main>
  )
}
