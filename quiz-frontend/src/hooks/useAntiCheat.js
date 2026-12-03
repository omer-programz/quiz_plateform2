import { useEffect } from 'react'

export function fullscreenSupported() {
  return Boolean(document.fullscreenEnabled && document.documentElement.requestFullscreen)
}

export function leaveFullscreen() {
  if (document.fullscreenElement) document.exitFullscreen().catch(() => {})
}

export function useAntiCheat(active, submit) {
  useEffect(() => {
    if (!active) return

    const onVisibility = () => {
      if (document.hidden) submit('Tab changed or window minimized')
    }
    const onBlur = () => submit('Switched to another window')
    const onFullscreen = () => {
      if (!document.fullscreenElement) submit('Left fullscreen')
    }
    const onPageHide = () => submit('Page reloaded')
    let width = window.innerWidth
    let height = window.innerHeight
    const onResize = () => {
      if (Math.abs(window.innerWidth - width) > 50 || Math.abs(window.innerHeight - height) > 50) {
        submit('Screen size was changed')
      }
    }

    document.addEventListener('visibilitychange', onVisibility)
    window.addEventListener('blur', onBlur)
    window.addEventListener('pagehide', onPageHide)
    if (fullscreenSupported()) document.addEventListener('fullscreenchange', onFullscreen)

    const armTimer = setTimeout(() => {
      width = window.innerWidth
      height = window.innerHeight
      if (fullscreenSupported()) window.addEventListener('resize', onResize)
    }, 1500)

    return () => {
      clearTimeout(armTimer)
      document.removeEventListener('visibilitychange', onVisibility)
      window.removeEventListener('blur', onBlur)
      window.removeEventListener('pagehide', onPageHide)
      document.removeEventListener('fullscreenchange', onFullscreen)
      window.removeEventListener('resize', onResize)
    }
  }, [active, submit])
}
