import { signedIn, signedOut, store } from './store'

export const API_URL = (import.meta.env.VITE_API_URL || '').replace(/\/$/, '')

export function getToken() {
  return store.getState().auth.token
}

export function saveLogin(token, user) {
  store.dispatch(signedIn({ token, user }))
}

export function clearLogin() {
  store.dispatch(signedOut())
}

export async function api(path, options = {}) {
  const { method = 'GET', body, auth = false, token, signal, keepalive } = options
  const headers = {}
  if (body) headers['Content-Type'] = 'application/json'

  const bearer = token || (auth ? getToken() : null)
  if (bearer) headers.Authorization = 'Bearer ' + bearer

  let res
  try {
    res = await fetch(API_URL + '/api' + path, {
      method,
      headers,
      signal,
      keepalive,
      body: body ? JSON.stringify(body) : undefined,
    })
  } catch {
    throw new Error('Cannot reach the server. Is the backend running?')
  }

  const data = await res.json().catch(() => ({}))
  if (!res.ok) {
    const err = new Error(data.error || 'Something went wrong')
    err.status = res.status
    throw err
  }
  return data
}