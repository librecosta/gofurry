import { useEffect, useEffectEvent } from 'react'
import type { Locale } from '../../locale-path'

export const publicPath = (locale: Locale, uid: number) => (locale === 'zh' ? '/zh' : '') + '/users/' + uid

// No profile fields or user identifiers travel between tabs.
export function visibilityChanged() {
  invalidate('gf-profile-visibility')
}

export function reviewChanged(target: string) {
  invalidate('gf-review-stats')
  invalidate('gf-review-' + target)
}

function invalidate(topic: string) {
  if (typeof BroadcastChannel === 'undefined') return
  const channel = new BroadcastChannel(topic)
  channel.postMessage(null)
  channel.close()
}

export function useProfileRefresh(reload: () => void) {
  useRefresh('gf-profile-visibility', reload)
}

export function useReviewStatsRefresh(reload: () => void) {
  useRefresh('gf-review-stats', reload)
}

export function useReviewRefresh(target: string | undefined, reload: () => void) {
  useRefresh(target && 'gf-review-' + target, reload)
}

function useRefresh(topic: string | undefined, reload: () => void) {
  const refresh = useEffectEvent(reload)
  useEffect(() => {
    if (!topic) return
    const channel = typeof BroadcastChannel === 'function' ? new BroadcastChannel(topic) : null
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
  }, [topic])
}
