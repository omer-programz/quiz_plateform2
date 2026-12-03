import { Router } from 'express'
import bcrypt from 'bcryptjs'
import jwt from 'jsonwebtoken'
import { AppDataSource } from './data-source.js'
import { User } from './entities.js'

const router = Router()

function makeToken(user) {
  return jwt.sign({ id: user.id, role: user.role }, process.env.JWT_SECRET, {
    expiresIn: '7d',
    algorithm: 'HS256',
  })
}

function publicUser(user) {
  return { id: user.id, name: user.name, email: user.email, role: user.role }
}

export function verifyTeacherToken(token) {
  const user = jwt.verify(token, process.env.JWT_SECRET, { algorithms: ['HS256'] })
  if (!Number.isInteger(user.id) || !['teacher', 'admin'].includes(user.role)) {
    throw new Error('Invalid teacher token')
  }
  return user
}

// Is middleware se protected routes ko pata chalta hai ke kaun login hai
export function requireAuth(req, res, next) {
  const header = req.headers.authorization || ''
  const token = header.startsWith('Bearer ') ? header.slice(7) : null
  if (!token) {
    return res.status(401).json({ error: 'Please login first' })
  }
  try {
    req.user = verifyTeacherToken(token)
    next()
  } catch {
    res.status(401).json({ error: 'Session expired. Please login again' })
  }
}

router.post('/register', async (req, res) => {
  try {
    const { name, email, password } = req.body || {}
    const cleanName = String(name || '').trim()
    const cleanEmail = String(email || '').trim().toLowerCase()

    if (cleanName.length < 3 || cleanName.length > 100) {
      return res.status(400).json({ error: 'Name must be 3 to 100 characters' })
    }
    if (cleanEmail.length > 150 || !/^[^\s@]+@[^\s@]+$/.test(cleanEmail)) {
      return res.status(400).json({ error: 'Enter a valid email' })
    }
    if (typeof password !== 'string' || password.length < 6 || Buffer.byteLength(password) > 72) {
      return res.status(400).json({ error: 'Password must be at least 6 characters and at most 72 bytes' })
    }

    const repo = AppDataSource.getRepository(User)
    const exists = await repo.findOneBy({ email: cleanEmail })
    if (exists) {
      return res.status(409).json({ error: 'This email is already registered' })
    }

    const passwordHash = await bcrypt.hash(password, 10)
    const user = await repo.save({
      name: cleanName,
      email: cleanEmail,
      passwordHash: passwordHash,
      role: 'teacher',
    })

    res.status(201).json({ token: makeToken(user), user: publicUser(user) })
  } catch (err) {
    if (err.code === '23505') return res.status(409).json({ error: 'This email is already registered' })
    console.error(err)
    res.status(500).json({ error: 'Something went wrong' })
  }
})

router.post('/login', async (req, res) => {
  try {
    const { email, password } = req.body || {}
    const cleanEmail = String(email || '').trim().toLowerCase()

    const repo = AppDataSource.getRepository(User)
    const user = await repo.findOneBy({ email: cleanEmail })
    const ok = user && (await bcrypt.compare(String(password || ''), user.passwordHash))

    if (!ok) {
      return res.status(401).json({ error: 'Wrong email or password' })
    }

    res.json({ token: makeToken(user), user: publicUser(user) })
  } catch (err) {
    console.error(err)
    res.status(500).json({ error: 'Something went wrong' })
  }
})

router.get('/me', requireAuth, async (req, res) => {
  try {
    const user = await AppDataSource.getRepository(User).findOneBy({ id: req.user.id })
    if (!user) {
      return res.status(401).json({ error: 'User not found' })
    }
    res.json({ user: publicUser(user) })
  } catch (err) {
    console.error(err)
    res.status(500).json({ error: 'Something went wrong' })
  }
})

export default router
