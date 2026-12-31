import { announce, browserEvents } from '@gofurry/account/events'
import { useEffect, useEffectEvent } from 'react'
import type { Locale } from '../../locale-path'

export const publicPath = (locale: Locale, uid: number) => (locale === 'zh' ? '/zh' : '') + '/users/' + uid

// No profile fields or user identifiers travel between tabs.
export function visibilityChanged() {
  announce('gf-profile-visibility')
}

export function reviewChanged(target: string) {
  announce('gf-review-stats')
  announce('gf-review-' + target)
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
    const channel = browserEvents(topic, () => refresh())
    const restore = (e: PageTransitionEvent) => {
      if (e.persisted) refresh()
    }
    window.addEventListener('pageshow', restore)
    return () => {
      channel.close()
      window.removeEventListener('pageshow', restore)
    }
  }, [topic])
}

// Management changes come from another origin and cannot use our browser channel.
export function usePublicRefresh(reload: () => void) {
  const refresh = useEffectEvent(reload)
  useEffect(() => {
    const visible = () => {
      if (document.visibilityState === 'visible') refresh()
    }
    document.addEventListener('visibilitychange', visible)
    return () => document.removeEventListener('visibilitychange', visible)
  }, [])
}
