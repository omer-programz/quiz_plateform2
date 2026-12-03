export class HttpError extends Error {
  constructor(status, message) {
    super(message)
    this.status = status
  }
}

export function apiError(error, req, res, next) {
  if (res.headersSent) return next(error)
  if (error instanceof HttpError) return res.status(error.status).json({ error: error.message })
  if (error.type === 'entity.parse.failed') return res.status(400).json({ error: 'Invalid JSON' })
  if (error.type === 'entity.too.large') return res.status(413).json({ error: 'Request is too large' })
  console.error(error)
  res.status(500).json({ error: 'Something went wrong' })
}
