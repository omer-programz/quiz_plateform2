import { useCallback, useEffect, useState } from 'react'
import { io } from 'socket.io-client'
import { API_URL, api } from '../api'

function finished(state) {
  return ['finished', 'submitted', 'cancelled'].includes(state?.phase || state?.status)
}

export function useLiveState({ code, path, role, token, initialState }) {
  const [state, setState] = useState(initialState ?? null)
  const [error, setError] = useState(null)
  const [revision, setRevision] = useState(0)
  const refresh = useCallback(() => setRevision((number) => number + 1), [])
  const terminal = finished(state)

  useEffect(() => {
    if (terminal) return
    const controller = new AbortController()
    let loading = false
    let pending = false
    let stopped = false

    async function load() {
      if (stopped) return
      if (loading) {
        pending = true
        return
      }
      loading = true
      try {
        const data = await api(path, { token, signal: controller.signal })
        if (!stopped) {
          setState((previous) => ((finished(previous) || previous?.serverNow > data.serverNow) ? previous : data))
          setError(null)
        }
      } catch (requestError) {
        if (!stopped) setError(requestError)
      } finally {
        loading = false
        if (pending) {
          pending = false
          load()
        }
      }
    }

    const socket = io(API_URL || undefined, { auth: { code, role, token }, autoConnect: false })
    socket.on('connect', load)
    socket.on('live:changed', load)
    socket.connect()
    const heartbeat = setInterval(load, 2500)
    load()

    return () => {
      stopped = true
      controller.abort()
      socket.disconnect()
      clearInterval(heartbeat)
    }
  }, [code, path, revision, role, terminal, token])

  return { state, setState, error, refresh }
}

export function useSecondsLeft(endsAt, serverNow) {
  const [seconds, setSeconds] = useState(0)

  useEffect(() => {
    if (!endsAt) return
    const timeLeft = new Date(endsAt).getTime() - serverNow
    const expiresAt = performance.now() + timeLeft
    function tick() {
      setSeconds(Math.max(0, Math.ceil((expiresAt - performance.now()) / 1000)))
    }
    tick()
    const timer = setInterval(tick, 250)
    return () => clearInterval(timer)
  }, [endsAt, serverNow])

  return endsAt ? seconds : 0
}
