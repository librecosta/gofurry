import { useSyncExternalStore } from 'react'

const mobile = typeof window === 'undefined' ? null : window.matchMedia('(max-width: 840px)')
function subscribe(listener: () => void) {
  mobile?.addEventListener('change', listener)
  return () => mobile?.removeEventListener('change', listener)
}
export function useMobile() {
  return useSyncExternalStore(
    subscribe,
    () => !!mobile?.matches,
    () => false,
  )
}
