import { createContext, useContext, useEffect, useState, type ReactNode } from 'react'
import { createServerFn, createServerOnlyFn } from '@tanstack/react-start'
import { regionCookie, storeRegion, type StoreRegion } from './games/markets'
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
  setTheme: (theme: ThemePreference) => void
}
const PreferencesContext = createContext<Context | null>(null)

export function MainPreferencesProvider({ initial, publicShell, children }: { initial: MainPreferences; publicShell: boolean; children: ReactNode }) {
  const [themePreference, changeThemePreference] = useState<ThemePreference>('system')
  const theme = useSystemTheme(themePreference)
  useEffect(() => {
    if (!publicShell) return
    const cookies = document.cookie.split(/;\s*/)
    const saved = (name: string) => cookies.find(cookie => cookie.startsWith(name + '='))?.slice(name.length + 1)
    changeThemePreference(readTheme(saved(themeCookie)))
  }, [publicShell])
  return <PreferencesContext value={{ ...initial, theme, themePreference,
    contentPreference: initial.initialContent ?? 'SFW',
    setTheme: value => { remember(themeCookie, value); changeThemePreference(value) },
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
