import { lazy, Suspense } from 'react'
import { Routes, Route } from 'react-router-dom'

const JoinPage = lazy(() => import('./pages/JoinPage'))
const StudentHistory = lazy(() => import('./pages/StudentHistory'))
const TeacherInsights = lazy(() => import('./pages/TeacherInsights'))
const QuizPage = lazy(() => import('./pages/QuizPage'))
const TeacherLogin = lazy(() => import('./pages/TeacherLogin'))
const TeacherDashboard = lazy(() => import('./pages/TeacherDashboard'))
const QuizBuilder = lazy(() => import('./pages/QuizBuilder'))
const ResultsPage = lazy(() => import('./pages/ResultsPage'))
const LiveHost = lazy(() => import('./pages/LiveHost'))
const AdminPage = lazy(() => import('./pages/AdminPage'))
const NotFound = lazy(() => import('./pages/NotFound'))
const QuizSettings = lazy(() => import('./pages/QuizSettings'))
const TeacherWorkspace = lazy(() => import('./pages/TeacherWorkspace'))

function App() {
  return (
    <Suspense fallback={<main className="route-loading" role="status" aria-live="polite">Opening Quizora…</main>}>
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
    </Suspense>
  )
}

export default App
