import { announce, browserEvents } from '@gofurry/account/events'
import { currentStore } from './main/navigation-cache'
import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from 'react'
import { redirect, type ParsedLocation } from '@tanstack/react-router'
import { createIsomorphicFn, createServerFn, createServerOnlyFn } from '@tanstack/react-start'
import { isMarket, regionCookie, storeRegion, type StoreRegion } from './games/markets'
import { getCookie, setResponseHeader } from '@tanstack/react-start/server'
import { isPublicMainPath, localeForPath, localizedPath, type Locale } from './locale-path'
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
const localeCookie = 'gf-main-locale'
const preferredLanguage = createIsomorphicFn()
  .server(() => getCookie(localeCookie))
  .client(() => document.cookie.split(/;\s*/).find(pair => pair.startsWith(localeCookie + '='))?.slice(localeCookie.length + 1))

export function rememberLanguage(locale: Locale) {
  remember(localeCookie, locale)
}

type LanguageLocation = Pick<ParsedLocation, 'pathname' | 'searchStr' | 'hash'>

export function languageHref(location: LanguageLocation, locale: Locale, path = localizedPath(location.pathname, locale)) {
  let search = location.searchStr
  // Keyset cursors are bound to their language. Numeric pages and other filters are portable.
  if (/\/(?:games|sites)\/(?:directory|collections)(?:\/|$)/.test(path) && search) {
    const params = new URLSearchParams(search)
    if (params.has('after') || params.has('cursor')) {
      params.delete('after')
      params.delete('cursor')
      search = params.size ? '?' + params : ''
    }
  }
  return path + search + (location.hash ? '#' + location.hash : '')
}

export function redirectToPreferredLanguage(location: LanguageLocation, available?: Locale[]) {
  const next = preferredLanguage()
  if ((next !== 'zh' && next !== 'en') || next === localeForPath(location.pathname) || (available && !available.includes(next))) return
  const href = languageHref(location, next)
  if (/^\/[\\/]/.test(href)) return
  throw redirect({ href, replace: true, statusCode: 307, headers: { 'Cache-Control': 'private, no-store', Vary: 'Cookie' } })
}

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
