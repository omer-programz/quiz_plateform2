import { configureStore, createSlice } from '@reduxjs/toolkit'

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

const auth = createSlice({
  name: 'auth',
  initialState: savedLogin(),
  reducers: {
    signedIn: (state, action) => action.payload,
    signedOut: () => ({ token: null, user: null }),
  },
})

export const store = configureStore({ reducer: { auth: auth.reducer } })
export const { signedIn, signedOut } = auth.actions

store.subscribe(() => {
  const { auth: { token, user } } = store.getState()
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
})
