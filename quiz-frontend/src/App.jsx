import { Routes, Route } from 'react-router-dom'
import ProtectedRoute from './ProtectedRoute'
import JoinPage from './pages/JoinPage'
import QuizPage from './pages/QuizPage'
import TeacherLogin from './pages/TeacherLogin'
import TeacherDashboard from './pages/TeacherDashboard'
import QuizBuilder from './pages/QuizBuilder'
import ResultsPage from './pages/ResultsPage'
import LiveHost from './pages/LiveHost'
import AdminPage from './pages/AdminPage'
import NotFound from './pages/NotFound'
import TeacherShell from './pages/TeacherShell'
import StudentHistory from './pages/StudentHistory'
import TeacherInsights from './pages/TeacherInsights'
import QuizSettings from './pages/QuizSettings'

function TeacherWorkspace({ children, admin = false }) {
  return (
    <ProtectedRoute admin={admin}>
      <TeacherShell>{children}</TeacherShell>
    </ProtectedRoute>
  )
}

function App() {
  return (
    <Routes>
      <Route path="/" element={<JoinPage />} />
      <Route path="/student/results" element={<StudentHistory />} />
      <Route path="/teacher/insights" element={<TeacherWorkspace><TeacherInsights /></TeacherWorkspace>} />
      <Route path="/quiz/:code" element={<QuizPage />} />
      <Route path="/teacher/login" element={<TeacherLogin />} />
      <Route path="/teacher/dashboard" element={<TeacherWorkspace><TeacherDashboard /></TeacherWorkspace>} />
      <Route path="/teacher/quiz/new" element={<TeacherWorkspace><QuizBuilder /></TeacherWorkspace>} />
      <Route path="/teacher/results/:quizId" element={<TeacherWorkspace><ResultsPage /></TeacherWorkspace>} />
      <Route path="/teacher/quiz/:quizId/edit" element={<TeacherWorkspace><QuizBuilder /></TeacherWorkspace>} />
      <Route path="/teacher/quiz/:quizId/settings" element={<TeacherWorkspace><QuizSettings /></TeacherWorkspace>} />
      <Route path="/teacher/live/:code" element={<TeacherWorkspace><LiveHost /></TeacherWorkspace>} />
      <Route path="/admin" element={<TeacherWorkspace admin><AdminPage /></TeacherWorkspace>} />
      <Route path="*" element={<NotFound />} />
    </Routes>
  )
}

export default App
