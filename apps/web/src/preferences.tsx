import { webConfig } from './web-config.server'
import { createContext, useContext, useEffect, useState, type ReactNode } from 'react'
import { createServerFn, createServerOnlyFn } from '@tanstack/react-start'
import { getCookie, setResponseHeader } from '@tanstack/react-start/server'
import { localeForPath, type Locale, type Region } from './locale-path'
import { readTheme, remember, useSystemTheme, type Theme, type ThemePreference } from './appearance'
import { mainDocumentMediaPolicy } from './games/published-media'

export type MainContentPreference = 'SFW' | 'NSFW'
type MainPreferences = { region: Region; locale: Locale; initialContent?: MainContentPreference }

const themeCookie = 'gf-main-theme'
const contentCookie = 'gf-main-content'

export function isGameCollectionsPath(path: string) {
  return /^(?:\/(?:en|zh))?\/games\/collections(?:\/|$)/.test(path)
}

export const readMainContentPreference = createServerOnlyFn((region: Region): MainContentPreference => {
  return region === 'INTL' && getCookie(contentCookie) === 'NSFW' ? 'NSFW' : 'SFW'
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
  const region = webConfig().region
  setResponseHeader('Content-Security-Policy', mainDocumentMediaPolicy)
  setResponseHeader('Referrer-Policy', 'no-referrer')
  const locale = localeForPath(pathname, region)
  if (!isGameCollectionsPath(pathname) || region !== 'INTL') return { region, locale }
  setResponseHeader('Vary', 'Cookie')
  const initialContent = readMainContentPreference(region)
  if (initialContent === 'NSFW') setResponseHeader('Cache-Control', 'private, no-store')
  return { region, locale, initialContent }
})

type Context = MainPreferences & {
  theme: Theme
  themePreference: ThemePreference
  contentPreference: MainContentPreference
  setTheme: (theme: ThemePreference) => void
  setContentPreference: (preference: MainContentPreference) => void
}
const PreferencesContext = createContext<Context | null>(null)

export function MainPreferencesProvider({ initial, publicShell, children }: { initial: MainPreferences; publicShell: boolean; children: ReactNode }) {
  const [themePreference, changeThemePreference] = useState<ThemePreference>('system')
  const [savedContent, changeContent] = useState<MainContentPreference>(initial.initialContent ?? 'SFW')
  const theme = useSystemTheme(themePreference)
  useEffect(() => {
    if (!publicShell) return
    const cookies = document.cookie.split(/;\s*/)
    const saved = (name: string) => cookies.find(cookie => cookie.startsWith(name + '='))?.slice(name.length + 1)
    changeThemePreference(readTheme(saved(themeCookie)))
    changeContent(saved(contentCookie) === 'NSFW' ? 'NSFW' : 'SFW')
  }, [publicShell])
  return <PreferencesContext value={{ ...initial, theme, themePreference,
    contentPreference: initial.region === 'INTL' ? savedContent : 'SFW',
    setTheme: value => { remember(themeCookie, value); changeThemePreference(value) },
    setContentPreference: value => {
      if (initial.region === 'INTL') { remember(contentCookie, value); changeContent(value) }
    },
  }}>{children}</PreferencesContext>
}

export function usePreferences() {
  const value = useContext(PreferencesContext)
  if (!value) throw new Error('MainPreferencesProvider is required')
  return value
}
