import ProtectedRoute from '../ProtectedRoute'
import TeacherShell from './TeacherShell'

export default function TeacherWorkspace({ children, admin = false }) {
  return (
    <ProtectedRoute admin={admin}>
      <TeacherShell>{children}</TeacherShell>
    </ProtectedRoute>
  )
}
