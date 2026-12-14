import { Navigate } from 'react-router-dom'
import { useAuth } from './store'

function ProtectedRoute({ children, admin = false }) {
  const { token, user } = useAuth()
  if (!token) return <Navigate to="/teacher/login" replace />
  if (admin && user?.role !== 'admin') return <Navigate to="/teacher/dashboard" replace />
  return children
}

export default ProtectedRoute
