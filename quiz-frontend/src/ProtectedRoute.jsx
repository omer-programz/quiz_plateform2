import { Navigate } from 'react-router-dom'
import { useSelector } from 'react-redux'

function ProtectedRoute({ children, admin = false }) {
  const { token, user } = useSelector((state) => state.auth)
  if (!token) {
    return <Navigate to="/teacher/login" replace />
  }
  if (admin && user?.role !== 'admin') return <Navigate to="/teacher/dashboard" replace />
  return children
}

export default ProtectedRoute
