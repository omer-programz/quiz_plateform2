import { useEffect, useState } from 'react'
import EntryNavigation from './EntryNavigation'
import QuizoraObject from './QuizoraObject'

export default function EntryLayout({ description, title, hint, children }) {
  const [showSplash, setShowSplash] = useState(true)
  useEffect(() => {
    const timer = window.setTimeout(() => setShowSplash(false), 720)
    return () => clearTimeout(timer)
  }, [])

  return (
    <main className="entry-layout">
      {showSplash && <div className="quiz-splash" aria-hidden="true"><div className="quiz-splash-content"><div className="quiz-splash-mark">Q</div><span>Quizora Assessment Studio</span></div></div>}
      <header className="entry-welcome">
        <div><span className="eyebrow">QUIZORA / LEARNING TOOLS</span><h1>Make every answer count.</h1><p>{description}</p></div>
        <div className="entry-art" aria-hidden="true"><QuizoraObject kind="graduation" /></div>
      </header>
      <section className="join-card entry-form" aria-labelledby="entry-title">
        <span className="eyebrow">ASSESSMENT STUDIO</span>
        <h2 id="entry-title">{title}</h2>
        <p>{hint}</p>
        {children}
      </section>
      <EntryNavigation />
    </main>
  )
}
