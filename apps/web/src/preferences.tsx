import { webConfig } from './web-config.server'
import { createContext, useContext, useEffect, useState, type ReactNode } from 'react'
import { createServerFn, createServerOnlyFn } from '@tanstack/react-start'
import { getCookie, setResponseHeader } from '@tanstack/react-start/server'
import { isPublicMainPath, localeForPath, type Locale, type Region } from './locale-path'
import { readTheme, remember, useSystemTheme, type Theme, type ThemePreference } from './appearance'
import { mainDocumentMediaPolicy } from './games/published-media'

export type MainContentPreference = 'SFW' | 'NSFW'
type MainPreferences = { region: Region; locale: Locale; initialContent?: MainContentPreference }

const themeCookie = 'gf-main-theme'
export const mainContentCookie = 'gf-main-content'

export const readMainContentPreference = createServerOnlyFn((region: Region): MainContentPreference => {
  return region === 'INTL' && getCookie(mainContentCookie) === 'NSFW' ? 'NSFW' : 'SFW'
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
  return { region, locale, initialContent: isPublicMainPath(pathname) ? readMainContentPreference(region) : undefined }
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
    setContentPreference: value => {
      if (initial.region === 'INTL') remember(mainContentCookie, value)
    },
  }}>{children}</PreferencesContext>
}

export function usePreferences() {
  const value = useContext(PreferencesContext)
  if (!value) throw new Error('MainPreferencesProvider is required')
  return value
}
