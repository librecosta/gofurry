import { renewalWindowSeconds } from '../content-preference'
import type { RegisteredRouter } from '@tanstack/react-router'
import { regionCookie, storeRegion } from '../games/markets'
import { localeForPath } from '../locale-path'
import type { MainPreferences } from '../preferences'

declare module '@tanstack/react-router' {
  interface StaticDataRouteOption {
    publicPageRetention?: number
  }
}

export type NavigationContext = { current?: () => MainPreferences | undefined; preload?: (path: string) => Promise<void> }

const minute = 60_000

export function publicPage(fresh: number, retain = 30) {
  return {
    staticData: { publicPageRetention: retain * minute },
    staleTime: fresh * minute, preloadStaleTime: fresh * minute,
    gcTime: retain * minute, preloadGcTime: retain * minute,
  }
}

export function currentStore() {
  const pair = document.cookie.split(/;\s*/).find(value => value.startsWith(regionCookie + '='))
  return storeRegion(pair?.slice(regionCookie.length + 1))
}

// Reuse only a mounted, server-confirmed safe document. Never infer access from a browser cookie.
export function navigationPreferences(current: MainPreferences | undefined, pathname: string) {
  if (current?.initialContent !== 'SFW' || current.renewalExpiresAt || current.store !== currentStore()) return
  if (current.contentExpiresAt && current.contentExpiresAt <= Date.now() + renewalWindowSeconds * 1000) return
  return { ...current, locale: localeForPath(pathname) }
}

function reusable(data: unknown) {
  if (!data || typeof data !== 'object') return false
  if (('mode' in data && data.mode !== 'SFW') || ('contentMode' in data && data.contentMode !== 'SFW')) return false
  if ('state' in data) return data.state === 'ready' || data.state === 'published' || data.state === 'available'
  if ('recentUnavailable' in data) return !data.recentUnavailable && 'editorial' in data && !!data.editorial
  return 'title' in data && 'origin' in data
}

// TanStack keys matches by route, path params and loaderDeps, not by cookies.
// Retire inactive matches before the next navigation can adopt them, including completed preloads.
export function installNavigationCache(router: RegisteredRouter, navigation: NavigationContext) {
  navigation.current = () => router.state.matches[0]?.context.preferences
  // Inactive matches drop their context, so keep just the scope of the last 24 loaders.
  const recent = new Map<string, MainPreferences>()
  function eligible() {
    return navigationPreferences(navigation.current?.(), window.location.pathname)
  }
  function prune(current = eligible()) {
    router.clearCache({ filter: match => {
      if (!match.staticData.publicPageRetention) return false
      if (!current) return true
      if (match.status === 'pending') return false
      if (Date.now() - match.updatedAt >= match.staticData.publicPageRetention) return true
      const source = recent.get(match.id)
      if (!source || source.store !== current.store || source.contentExpiresAt !== current.contentExpiresAt) return true
      const search = match.search
      return match.status !== 'success' || !reusable(match.loaderData) ||
        ['q', 'after', 'cursor', 'article', 'tags_all', 'tags_exclude'].some(key => key in search)
    } })
  }
  function remember(scope: MainPreferences | undefined, matches: readonly { id: string; staticData: { publicPageRetention?: number } }[] = []) {
    if (!scope) return
    for (const match of matches) {
      if (!match.staticData.publicPageRetention) continue
      recent.delete(match.id)
      recent.set(match.id, scope)
      if (recent.size > 24) recent.delete(recent.keys().next().value!)
    }
  }
  router.subscribe('onBeforeNavigate', () => {
    const current = eligible()
    remember(current, router.state.matches)
    prune(current)
  })
  router.subscribe('onResolved', () => prune())
  navigation.preload = async path => {
    const current = eligible()
    if (!current) return
    prune(current)
    remember(current, await router.preloadRoute({ to: path }))
    prune()
  }
}
