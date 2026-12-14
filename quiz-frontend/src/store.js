import { useSyncExternalStore } from 'react'

function savedLogin() {
  try {
    return {
      token: localStorage.getItem('token'),
      user: JSON.parse(localStorage.getItem('user')),
    }
  } catch {
    return { token: null, user: null }
  }
}

let state = { auth: savedLogin() }
const listeners = new Set()

function persistAuth() {
  const { token, user } = state.auth
  try {
    if (token) {
      localStorage.setItem('token', token)
      localStorage.setItem('user', JSON.stringify(user))
    } else {
      localStorage.removeItem('token')
      localStorage.removeItem('user')
    }
  } catch {
    // The current session still works when browser storage is unavailable.
  }
}

export const store = {
  getState() {
    return state
  },
  dispatch(action) {
    if (action?.type === 'auth/signedIn') state = { auth: action.payload }
    else if (action?.type === 'auth/signedOut') state = { auth: { token: null, user: null } }
    else return action
    persistAuth()
    listeners.forEach((listener) => listener())
    return action
  },
  subscribe(listener) {
    listeners.add(listener)
    return () => listeners.delete(listener)
  },
}

export const signedIn = (payload) => ({ type: 'auth/signedIn', payload })
export const signedOut = () => ({ type: 'auth/signedOut' })

export function useAuth(selector = (current) => current.auth) {
  return useSyncExternalStore(
    store.subscribe,
    () => selector(store.getState()),
    () => selector(store.getState()),
  )
}
