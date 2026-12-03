import { Server } from 'socket.io'
import { AppDataSource } from './data-source.js'
import { verifyTeacherToken } from './auth.js'
import { verifyAttemptToken } from './attempt-state.js'
import { Attempt, Session } from './entities.js'

export function attachRealtime(server, app, origins) {
  const io = new Server(server, {
    cors: { origin: origins },
    allowRequest: (req, callback) => callback(null, !req.headers.origin || origins.includes(req.headers.origin)),
  })
  io.use(async (socket, next) => {
    const { code, token, role } = socket.handshake.auth
    try {
      if (typeof code !== 'string' || !/^\d{6}$/.test(code)) throw new Error()
      let access
      if (role === 'host') {
        const user = verifyTeacherToken(token)
        access = await AppDataSource.getRepository(Session).existsBy({
          code, quiz: { mode: 'live', teacher: { id: user.id } },
        })
      } else {
        const id = verifyAttemptToken(token)
        access = await AppDataSource.getRepository(Attempt).existsBy({
          id, session: { code, quiz: { mode: 'live' } },
        })
      }
      if (!access) throw new Error()
      socket.data.room = 'live:' + code
      next()
    } catch {
      next(new Error('Live session access denied'))
    }
  })
  io.on('connection', (socket) => socket.join(socket.data.room))
  app.set('liveChanged', (code) => io.to('live:' + code).emit('live:changed'))
  return io
}
