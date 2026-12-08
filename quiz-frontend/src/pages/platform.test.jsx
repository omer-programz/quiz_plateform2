import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { Provider } from 'react-redux'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import AdminPage from './AdminPage'
import JoinPage from './JoinPage'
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
