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

function App() {
  return (
    <Routes>
      <Route path="/" element={<JoinPage />} />
      <Route path="/quiz/:code" element={<QuizPage />} />
      <Route path="/teacher/login" element={<TeacherLogin />} />
      <Route
        path="/teacher/dashboard"
        element={
          <ProtectedRoute>
            <TeacherDashboard />
          </ProtectedRoute>
        }
      />
      <Route
        path="/teacher/quiz/new"
        element={
          <ProtectedRoute>
            <QuizBuilder />
          </ProtectedRoute>
        }
      />
      <Route
        path="/teacher/results/:quizId"
        element={
          <ProtectedRoute>
            <ResultsPage />
          </ProtectedRoute>
        }
      />
      <Route path="/teacher/quiz/:quizId/edit" element={<ProtectedRoute><QuizBuilder /></ProtectedRoute>} />
      <Route path="/teacher/live/:code" element={<ProtectedRoute><LiveHost /></ProtectedRoute>} />
      <Route path="/admin" element={<ProtectedRoute admin><AdminPage /></ProtectedRoute>} />
      <Route path="*" element={<NotFound />} />
    </Routes>
  )
}

export default App