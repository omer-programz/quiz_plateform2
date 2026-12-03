import { AppDataSource } from '../data-source.js'
import { User } from '../entities.js'

const email = process.argv[2]?.trim().toLowerCase()
if (!email || !process.env.DATABASE_URL) {
  console.error('Usage: npm run admin:grant -- teacher@example.com (DATABASE_URL is required)')
  process.exit(1)
}
try {
  await AppDataSource.initialize()
  const result = await AppDataSource.getRepository(User).update({ email }, { role: 'admin' })
  if (!result.affected) throw new Error('Register a teacher account with that email first')
  console.log(`Granted administrator access to ${email}. Sign out and sign in again.`)
} catch (error) {
  console.error(error.message)
  process.exitCode = 1
} finally {
  if (AppDataSource.isInitialized) await AppDataSource.destroy()
}
