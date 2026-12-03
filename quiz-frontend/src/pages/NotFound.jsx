import { Link } from 'react-router-dom'

function NotFound() {
  return (
    <div className="join-card">
      <h1>404</h1>
      <p>This page does not exist.</p>
      <Link className="link" to="/">Go to home</Link>
    </div>
  )
}

export default NotFound