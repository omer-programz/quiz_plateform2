import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

const backend = process.env.QUIZ_BACKEND_URL || 'http://127.0.0.1:5000'
const proxy = {
  '/api': { target: backend, changeOrigin: true },
  '/socket.io': { target: backend, changeOrigin: true, ws: true },
}

export default defineConfig({
  plugins: [react()],
  server: { proxy },
  preview: { proxy },
  test: { environment: 'jsdom' },
})
