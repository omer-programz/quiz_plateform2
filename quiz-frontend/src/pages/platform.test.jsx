import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { Provider } from 'react-redux'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import AdminPage from './AdminPage'
import TeacherDashboard from './TeacherDashboard'
import JoinPage from './JoinPage'
import StudentHistory from './StudentHistory'
import QuizBuilder from './QuizBuilder'
import ProtectedRoute from '../ProtectedRoute'
import { clearLogin, saveLogin } from '../api'
import { store } from '../store'

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
  clearLogin()
})

describe('student join', () => {
  it('rejects incomplete codes and checks a valid code before navigating', async () => {
    const fetch = vi.fn().mockResolvedValue(new Response('{"mode":"exam"}'))
    vi.stubGlobal('fetch', fetch)
    render(
      <MemoryRouter>
        <Routes>
          <Route path="/" element={<JoinPage />} />
          <Route path="/quiz/:code" element={<h1>Quiz lobby</h1>} />
        </Routes>
      </MemoryRouter>,
    )
    const button = screen.getByRole('button', { name: 'Join Quiz' })
    fireEvent.click(button)
    expect(screen.getByText('Join code must be 6 digits')).toBeTruthy()
    expect(fetch).not.toHaveBeenCalled()
    fireEvent.change(screen.getByRole('textbox', { name: 'Join code' }), { target: { value: '123456' } })
    fireEvent.change(screen.getByRole('textbox', { name: 'Your name' }), { target: { value: 'Student Name' } })
    fireEvent.change(screen.getByRole('textbox', { name: 'Roll number' }), { target: { value: 'CS-024' } })
    fireEvent.click(button)
    expect(await screen.findByRole('heading', { name: 'Quiz lobby' })).toBeTruthy()
    expect(fetch).toHaveBeenCalledWith('/api/sessions/123456', expect.any(Object))
  })
})

describe('admin overview', () => {
  it('redirects a regular teacher away from the admin page', async () => {
    saveLogin('teacher-token', { role: 'teacher' })
    render(
      <Provider store={store}>
        <MemoryRouter initialEntries={['/admin']}>
          <Routes>
            <Route path="/admin" element={<ProtectedRoute admin><AdminPage /></ProtectedRoute>} />
            <Route path="/teacher/dashboard" element={<h1>Teacher Dashboard</h1>} />
          </Routes>
        </MemoryRouter>
      </Provider>,
    )
    expect(await screen.findByRole('heading', { name: 'Teacher Dashboard' })).toBeTruthy()
  })

  it('filters the admin account table by name or email', async () => {
    saveLogin('admin-token', { role: 'admin' })
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response(JSON.stringify({
      accounts: [
        { id: 1, name: 'Sam', email: 'sam@example.com', role: 'admin', quizCount: 2, createdAt: '2026-12-01' },
        { id: 2, name: 'Alex', email: 'alex@example.com', role: 'teacher', quizCount: 1, createdAt: '2026-12-01' },
      ],
      totals: { quizzes: 3, sessions: 2, submissions: 1 },
    }))))
    render(<MemoryRouter><AdminPage /></MemoryRouter>)
    expect(await screen.findByText('sam@example.com')).toBeTruthy()
    fireEvent.change(screen.getByRole('textbox', { name: 'Search accounts' }), { target: { value: 'alex@' } })
    expect(screen.queryByText('sam@example.com')).toBeNull()
    expect(screen.getByText('alex@example.com')).toBeTruthy()
  })
})


describe('teacher assessment management', () => {
  it('loads database summary and provides a first-assessment action', async () => {
    saveLogin('teacher-token', { role: 'teacher' })
    const fetch = vi.fn().mockResolvedValue(new Response(JSON.stringify({
      quizzes: [],
      summary: {
        totalAssessments: 3,
        liveAssessments: 1,
        activeJoinCodes: 2,
        questionsCreated: 7,
      },
    })))
    vi.stubGlobal('fetch', fetch)

    render(
      <MemoryRouter initialEntries={['/teacher/dashboard']}>
        <Routes>
          <Route path="/teacher/dashboard" element={<TeacherDashboard />} />
          <Route path="/teacher/quiz/new" element={<h1>Assessment builder</h1>} />
        </Routes>
      </MemoryRouter>,
    )

    expect(await screen.findByText('Your workspace is ready')).toBeTruthy()
    expect(screen.getByText('3 total')).toBeTruthy()
    expect(screen.getByText('7')).toBeTruthy()
    expect(fetch).toHaveBeenCalledWith('/api/quizzes', expect.objectContaining({
      headers: expect.objectContaining({ Authorization: 'Bearer teacher-token' }),
    }))

    fireEvent.click(screen.getByRole('button', { name: /Create your first assessment/ }))
    expect(await screen.findByRole('heading', { name: 'Assessment builder' })).toBeTruthy()
  })

  it('searches assessments through the authenticated backend endpoint', async () => {
    saveLogin('teacher-token', { role: 'teacher' })
    const summary = {
      totalAssessments: 3,
      liveAssessments: 1,
      activeJoinCodes: 1,
      questionsCreated: 7,
    }
    const fetch = vi.fn()
      .mockResolvedValueOnce(new Response(JSON.stringify({ quizzes: [], summary })))
      .mockResolvedValueOnce(new Response(JSON.stringify({
        quizzes: [{
          id: 41,
          title: 'Database Systems',
          department: 'Computer Science',
          classSection: 'BSCS-2A',
          mode: 'exam',
          gradingMode: 'automatic',
          questionCount: 4,
          totalMarks: 4,
          durationSeconds: 600,
          canEdit: true,
          joinCode: null,
        }],
        summary,
      })))
    vi.stubGlobal('fetch', fetch)

    render(
      <MemoryRouter initialEntries={['/teacher/dashboard']}>
        <Routes>
          <Route path="/teacher/dashboard" element={<TeacherDashboard />} />
        </Routes>
      </MemoryRouter>,
    )

    expect(await screen.findByText('Your workspace is ready')).toBeTruthy()
    fireEvent.change(screen.getByRole('searchbox', { name: 'Search assessments' }), {
      target: { value: 'Database' },
    })

    expect(await screen.findByText('Database Systems')).toBeTruthy()
    expect(fetch).toHaveBeenLastCalledWith('/api/quizzes?search=Database', expect.any(Object))
  })
})


describe('interactive assessment shortcuts and private results', () => {
  it('opens timing from the dashboard shortcut', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response(JSON.stringify({ quizzes: [], summary: {} }))))
    render(<MemoryRouter initialEntries={['/teacher/dashboard']}><Routes>
      <Route path="/teacher/dashboard" element={<TeacherDashboard />} />
      <Route path="/teacher/quiz/new" element={<QuizBuilder />} />
    </Routes></MemoryRouter>)
    fireEvent.click(screen.getByRole('button', { name: /Smart timing/ }))
    expect(await screen.findByRole('heading', { name: 'Create an assessment' })).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Short answer', exact: true }))
    expect(screen.getByText('Expected answer / marking guide')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'MCQ', exact: true }))
    expect(screen.getByRole('textbox', { name: 'Option 1' })).toBeTruthy()
  })

  it('loads private history with a POST and shows published marks', async () => {
    const secret = '0123456789abcdef0123456789abcdef'
    const fetch = vi.fn().mockResolvedValue(new Response(JSON.stringify({ attempts: [{
      id: 1, code: '123456', quizTitle: 'Database Quiz', startedAt: '2026-12-01T12:00:00Z',
      status: 'submitted', score: 8, total: 10, grading: { percent: 80, grade: 'B' },
    }] })))
    vi.stubGlobal('fetch', fetch)
    render(<MemoryRouter><StudentHistory /></MemoryRouter>)
    fireEvent.change(screen.getByLabelText('Roll number'), { target: { value: 'CS-024' } })
    fireEvent.change(screen.getByLabelText('Private results code'), { target: { value: secret } })
    fireEvent.click(screen.getByRole('button', { name: 'View my results' }))
    expect(await screen.findByText('Database Quiz')).toBeTruthy()
    expect(screen.getByText('8 / 10 marks · 80% · Grade B')).toBeTruthy()
    expect(fetch).toHaveBeenCalledWith('/api/attempts/history', expect.objectContaining({
      method: 'POST', body: JSON.stringify({ rollNumber: 'CS-024', historyCode: secret, code: '' }),
    }))
  })
})
