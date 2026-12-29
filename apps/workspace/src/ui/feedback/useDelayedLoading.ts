import { useLayoutEffect, useState } from 'react'

// Delay only the visual cue. Controls and aria-busy follow pending immediately.
export function useDelayedLoading(pending: boolean, delay = 150) {
  const [visible, setVisible] = useState(false)
  useLayoutEffect(() => {
    setVisible(false)
    if (!pending || delay <= 0) return
    const timer = window.setTimeout(() => setVisible(true), delay)
    return () => window.clearTimeout(timer)
  }, [pending, delay])
  return pending && (delay <= 0 || visible)
}
