import { NavLink } from 'react-router-dom'

export default function EntryNavigation() {
  return (
    <nav className="entry-navigation" aria-label="Quiz platform">
      <NavLink to="/" end>
        <span aria-hidden="true">▤</span> Student
      </NavLink>
      <NavLink to="/student/results" end><span aria-hidden="true">✓</span> My results</NavLink>
      <NavLink to="/teacher/login" end>
        <span aria-hidden="true">▦</span> Teacher
      </NavLink>
    </nav>
  )
}
