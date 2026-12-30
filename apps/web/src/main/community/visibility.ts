import { useEffect, useEffectEvent } from 'react'
import type { Locale } from '../../locale-path'

export const publicPath = (locale: Locale, uid: number) => (locale === 'zh' ? '/zh' : '') + '/users/' + uid

// No profile fields or user identifiers travel between tabs.
export function visibilityChanged() {
  if (typeof BroadcastChannel === 'undefined') return
  const channel = new BroadcastChannel('gf-profile-visibility')
  channel.postMessage(null)
  channel.close()
}
export function useProfileRefresh(reload: () => void) {
  const refresh = useEffectEvent(reload)
  useEffect(() => {
    const channel =
      typeof BroadcastChannel === 'function' ? new BroadcastChannel('gf-profile-visibility') : null
    const restore = (e: PageTransitionEvent) => {
      if (e.persisted) refresh()
    }
    const invalidate = () => refresh()
    channel?.addEventListener('message', invalidate)
    window.addEventListener('pageshow', restore)
    return () => {
      channel?.close()
      window.removeEventListener('pageshow', restore)
    }
  }, [])
}
