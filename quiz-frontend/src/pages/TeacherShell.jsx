import { Link, useLocation, useNavigate } from 'react-router-dom'
import { useSelector } from 'react-redux'
import { clearLogin } from '../api'

export default function TeacherShell({ children }) {
  const location = useLocation()
  const navigate = useNavigate()
  const user = useSelector((state) => state.auth.user)
  const active = location.pathname
  const onDashboard = active === '/teacher/dashboard'
  const onCreate = active.includes('/teacher/quiz/')
  const onAdmin = active === '/admin'
  const initial = (user?.name || 'T').trim().charAt(0).toUpperCase()

  function logout() {
    clearLogin()
    navigate('/teacher/login')
  }

  return (
    <div className="teacher-shell">
      <aside className="teacher-sidebar">
        <Link to="/teacher/dashboard" className="studio-brand">
          <span className="studio-brand-mark">Q</span>
          <span><strong>Quizora</strong><small>ASSESSMENT STUDIO</small></span>
        </Link>
        <div className="sidebar-label">WORKSPACE</div>
        <nav className="sidebar-nav" aria-label="Teacher navigation">
          <Link to="/teacher/dashboard" className={onDashboard ? 'active' : ''}><span className="nav-symbol">▦</span>Overview</Link>
          <Link to="/teacher/quiz/new" className={onCreate ? 'active' : ''}><span className="nav-symbol">＋</span>Create assessment</Link>
          {user?.role === 'admin' && <Link to="/admin" className={active === '/admin' ? 'active' : ''}><span className="nav-symbol">⌘</span>Admin panel</Link>}
        </nav>
        <div className="sidebar-tip"><span>✦</span><strong>Make learning count.</strong><small>Build better assessments with flexible question types and smart timing.</small></div>
        <div className="sidebar-user">
          <span className="user-avatar">{initial}</span>
          <span className="user-copy"><strong>{user?.name || 'Teacher'}</strong><small>{user?.email || 'Teacher account'}</small></span>
          <button type="button" onClick={logout} aria-label="Log out" title="Log out">↗</button>
        </div>
      </aside>
      <div className="teacher-main">
        <header className="teacher-topbar">
          <div className="topbar-heading">
            <Link to="/teacher/dashboard" className="mobile-studio-brand" aria-label="Quizora home"><span>Q</span></Link>
            <div><span className="topbar-kicker">{onAdmin ? 'PLATFORM ADMINISTRATION' : 'TEACHER WORKSPACE'}</span><strong>{onDashboard ? 'Overview' : onCreate ? 'Assessment builder' : onAdmin ? 'Admin control centre' : 'Assessment workspace'}</strong></div>
          </div>
          <div className="topbar-user"><span className="topbar-dot"/><span>Manage your assessments in one place</span><span className="user-avatar">{initial}</span></div>
        </header>
        <div className="teacher-page">{children}</div>
        <nav className={user?.role === 'admin' ? 'teacher-mobile-nav admin' : 'teacher-mobile-nav'} aria-label="Mobile teacher navigation">
          <Link to="/teacher/dashboard" className={onDashboard ? 'active' : ''}><span>▦</span><small>Home</small></Link>
          <Link to="/teacher/quiz/new" className={onCreate ? 'active' : ''}><span>＋</span><small>Create</small></Link>
          {user?.role === 'admin' && <Link to="/admin" className={active === '/admin' ? 'active' : ''}><span>⌘</span><small>Admin</small></Link>}
          <button type="button" onClick={logout}><span>↗</span><small>Sign out</small></button>
        </nav>
      </div>
    </div>
  )
}
