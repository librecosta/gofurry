import { announce, browserEvents } from '@gofurry/account/events'
import { currentStore } from './main/navigation-cache'
import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from 'react'
import { createServerFn, createServerOnlyFn } from '@tanstack/react-start'
import { isMarket, regionCookie, storeRegion, type StoreRegion } from './games/markets'
import { getCookie, setResponseHeader } from '@tanstack/react-start/server'
import { isPublicMainPath, localeForPath, type Locale } from './locale-path'
import { readTheme, remember, useSystemTheme, type Theme, type ThemePreference } from './appearance'
import { mainDocumentMediaPolicy } from './games/published-media'
import { readContentConfirmation } from './content-preference.server'
import type { MainContentPreference } from './content-preference'

export type { MainContentPreference } from './content-preference'
export type MainPreferences = {
  locale: Locale
  store?: StoreRegion
  initialContent?: MainContentPreference
  contentExpiresAt?: number
  renewalExpiresAt?: number
}

const themeCookie = 'gf-main-theme'
export const readMainContentPreference = createServerOnlyFn((): MainContentPreference => {
  return readContentConfirmation().mode
})

export const mainAppearanceScript = `{
  const root = document.documentElement;
  const saved = document.cookie.match(/(?:^|;\\s*)${themeCookie}=(light|dark|system)(?:;|$)/)?.[1] ?? 'system';
  root.dataset.themePreference = saved;
  root.dataset.theme = saved === 'system' ? (matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light') : saved;
}`

export const readMainPreferences = createServerFn({ method: 'GET' }).validator((pathname: string) => {
  if (typeof pathname !== 'string' || pathname.length > 2048) throw new Error('Invalid pathname')
  return pathname
}).handler(({ data: pathname }): MainPreferences => {
  setResponseHeader('Content-Security-Policy', mainDocumentMediaPolicy(/^\/lab\/ui(?:\/main)?\/?$/.test(pathname), pathname.startsWith('/s/')))
  setResponseHeader('Referrer-Policy', 'no-referrer')
  const locale = localeForPath(pathname)
  if (!isPublicMainPath(pathname)) return { locale }
  const { mode, expiresAt, renewalExpiresAt } = readContentConfirmation(true)
  return { locale, store: storeRegion(getCookie(regionCookie)), initialContent: mode, contentExpiresAt: expiresAt, renewalExpiresAt }
})

type Context = MainPreferences & {
  theme: Theme
  themePreference: ThemePreference
  contentPreference: MainContentPreference
  setStore: (region: StoreRegion) => void
  setTheme: (theme: ThemePreference) => void
}
const PreferencesContext = createContext<Context | null>(null)

export function MainPreferencesProvider({ initial, publicShell, children }: { initial: MainPreferences; publicShell: boolean; children: ReactNode }) {
  const [themePreference, changeThemePreference] = useState<ThemePreference>('system')
  const theme = useSystemTheme(themePreference)
  const [store, setRegion] = useState(initial.store ?? 'auto')
  const marketEvents = useRef<ReturnType<typeof browserEvents> | null>(null)
  const syncStore = useCallback(() => {
    const next = currentStore()
    if (next !== initial.store) {
      const url = new URL(window.location.href)
      const path = url.pathname.replace(/^\/zh(?=\/|$)/, '') || '/'
      // Profiles already carry every quote. Directory overrides also stand alone.
      const pinned = /^\/games\/directory\/?$/.test(path) && isMarket(url.searchParams.get('market'))
      if (!pinned && /^\/(?:games(?:\/directory|\/collections\/[^/]+(?:\/[^/]+)?)?\/?)?$/.test(path)) {
        url.searchParams.delete('after')
        window.location.replace(url)
        return
      }
    }
    setRegion(next)
  }, [initial.store])
  useEffect(() => {
    if (!publicShell) return
    function syncTheme() {
      const pair = document.cookie.split(/;\s*/).find(value => value.startsWith(themeCookie + '='))
      changeThemePreference(readTheme(pair?.slice(themeCookie.length + 1)))
    }
    function sync() {
      if (document.hidden) return
      syncTheme()
      syncStore()
    }
    const themes = browserEvents('gf-main-theme', syncTheme)
    const stores = browserEvents('gf-main-store', syncStore)
    marketEvents.current = stores
    syncTheme()
    syncStore()
    document.addEventListener('visibilitychange', sync)
    window.addEventListener('pageshow', sync)
    return () => {
      themes.close()
      stores.close()
      marketEvents.current = null
      document.removeEventListener('visibilitychange', sync)
      window.removeEventListener('pageshow', sync)
    }
  }, [publicShell, syncStore])
  return <PreferencesContext value={{ ...initial, store, theme, themePreference,
    contentPreference: initial.initialContent ?? 'SFW',
    setStore: value => {
      remember(regionCookie, value)
      marketEvents.current?.post()
      syncStore()
    },
    setTheme: value => {
      remember(themeCookie, value)
      changeThemePreference(value)
      announce('gf-main-theme')
    },
  }}>{children}</PreferencesContext>
}

export function usePreferences() {
  const value = useContext(PreferencesContext)
  if (!value) throw new Error('MainPreferencesProvider is required')
  return value
}

export function useStoreRegion(): StoreRegion {
  return useContext(PreferencesContext)?.store ?? 'auto'
}
