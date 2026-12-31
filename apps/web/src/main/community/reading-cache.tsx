import { createContext, useContext, useEffect, useMemo, type ReactNode } from 'react'
import { browserEvents } from '@gofurry/account/events'
import { CurrentAccount } from '../../account/current'
import { usePreferences } from '../../preferences'

// One Main shell, never a module singleton or an SSR process cache.
type Entry = { value: unknown; expires: number; timer: number; personalized: boolean }
function readingCache() {
  const entries = new Map<string, Entry>()
  function remove(key: string) {
    window.clearTimeout(entries.get(key)?.timer)
    entries.delete(key)
  }
  function clear() {
    for (const key of entries.keys()) remove(key)
  }
  function put(key: string, value: unknown, expires: number, personalized: boolean) {
    remove(key)
    const delay = expires - Date.now()
    if (delay <= 0) return
    if (entries.size >= 12) remove(entries.keys().next().value!)
    entries.set(key, { value, expires, personalized, timer: window.setTimeout(() => remove(key), delay) })
  }
  function get(key: string) {
    const e = entries.get(key)
    return e && e.expires > Date.now() ? e : undefined
  }
  // Update only the viewer's existing rows. Never synthesize a public row or change a lock.
  function like(value: { id: string; likes: number; liked: boolean }) {
    for (const entry of entries.values()) {
      if (!entry.personalized) continue
      const page = entry.value as { items?: { id?: string; liked?: boolean; lock?: string }[] }
      if (!page.items?.some(r => r.id === value.id && !r.lock && r.liked !== undefined)) continue
      entry.value = {
        ...page,
        items: page.items.map(r =>
          r.id === value.id && !r.lock && r.liked !== undefined ? { ...r, ...value } : r,
        ),
      }
    }
  }
  return { get, put, remove, clear, like }
}

export const ReadingCache = createContext<ReturnType<typeof readingCache> | null>(null)

export function ReadingProvider({ children }: { children: ReactNode }) {
  const account = useContext(CurrentAccount)?.entry
  const { locale, contentPreference } = usePreferences()
  const cache = useMemo(readingCache, [
    locale,
    contentPreference,
    account?.session,
    account?.profile?.services?.main,
    account?.profile?.display_name,
    account?.profile?.avatar?.small,
  ])
  useEffect(() => {
    const channels = ['gf-account', 'gf-profile-visibility', 'gf-review-stats', 'gf-follows'].map(topic =>
      browserEvents(topic, cache.clear),
    )
    const restore = (event: PageTransitionEvent) => {
      if (event.persisted) cache.clear()
    }
    window.addEventListener('pageshow', restore)
    return () => {
      window.removeEventListener('pageshow', restore)
      channels.forEach(bus => bus.close())
      cache.clear()
    }
  }, [cache])
  return <ReadingCache.Provider value={cache}>{children}</ReadingCache.Provider>
}
