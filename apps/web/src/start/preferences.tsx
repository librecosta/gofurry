import { webConfig } from '../web-config.server'
import { createContext, useContext, useEffect, useState, type ReactNode } from 'react'
import { useNavigate, useRouterState } from '@tanstack/react-router'
import { createServerFn } from '@tanstack/react-start'
import { getCookie, setResponseHeader } from '@tanstack/react-start/server'
import { isStartPath, localeForPath, localizedPath, type Region, type Locale } from '../locale-path'

import { readTheme, remember, useSystemTheme, type ThemePreference } from '../appearance'
import { readStartColorTheme, type StartColorTheme } from './color-theme'
export type { Locale } from '../locale-path'
export type { ThemePreference } from '../appearance'

export type ContentPreference = 'SFW' | 'NSFW'
export type StartMaterial = 'frosted' | 'liquid' | 'transparent'
export type StartPreferences = { region: Region; locale: Locale; themePreference: ThemePreference; contentPreference: ContentPreference; quickAccess: boolean; showFurrySearch: boolean; showHomepageEntry: boolean; startMaterial: StartMaterial; colorTheme: StartColorTheme }

function readStartMaterial(value: unknown): StartMaterial {
  return value === 'liquid' || value === 'transparent' ? value : 'frosted'
}

// Region belongs to the deployment; no request parameter or preference changes it.
export const readStartPreferences = createServerFn({ method: 'GET' }).validator((pathname: string) => {
  if (typeof pathname !== 'string' || pathname.length > 2048) throw new Error('Invalid pathname')
  return pathname
}).handler(({ data: pathname }): StartPreferences => {
  const region = webConfig().region
  setResponseHeader('Cache-Control', 'private, no-store')
  setResponseHeader('Vary', 'Cookie')
  const locale = getCookie('gf-locale')
  const themePreference = readTheme(getCookie('gf-theme'))
  return {
    region,
    locale: isStartPath(pathname) ? localeForPath(pathname, region) : locale === 'zh' || locale === 'en' ? locale : region === 'CN' ? 'zh' : 'en',
    themePreference,
    quickAccess: getCookie(`gf-quick-access-${region}`) === '1',
    showFurrySearch: getCookie(`gf-furry-search-${region}`) !== '0',
    showHomepageEntry: getCookie(`gf-homepage-entry-${region}`) !== '0',
    startMaterial: readStartMaterial(getCookie(`gf-start-material-${region}`)),
    colorTheme: readStartColorTheme(getCookie(`gf-start-color-theme-${region}`)),
    contentPreference: region === 'INTL' && getCookie('gf-content-preference') === 'NSFW' ? 'NSFW' : 'SFW',
  }
})

type Context = StartPreferences & { theme: 'light' | 'dark' } & { setLocale: (locale: Locale) => void; setTheme: (theme: ThemePreference) => void; setContentPreference: (value: ContentPreference) => void; setQuickAccess: (value: boolean) => void; setShowFurrySearch: (value: boolean) => void; setShowHomepageEntry: (value: boolean) => void; setStartMaterial: (value: StartMaterial) => void; setColorTheme: (value: StartColorTheme) => void }
const PreferencesContext = createContext<Context | null>(null)

export function StartPreferencesProvider({ initial, preview, children }: { initial: StartPreferences; preview: boolean; children: ReactNode }) {
  const save = (name: string, value: string) => { if (!preview) remember(name, value) }
  const navigate = useNavigate()
  const pathname = useRouterState({ select: (state) => state.location.pathname })
  const [legacyLocale, changeLocale] = useState<Locale | null>(null)
  const [themePreference, changeThemePreference] = useState(initial.themePreference)
  const theme = useSystemTheme(themePreference)
  const [contentPreference, changeContentPreference] = useState(initial.contentPreference)
  const [quickAccess, changeQuickAccess] = useState(initial.quickAccess)
  const [showFurrySearch, changeShowFurrySearch] = useState(initial.showFurrySearch)
  const [showHomepageEntry, changeShowHomepageEntry] = useState(initial.showHomepageEntry)
  const [startMaterial, changeStartMaterial] = useState(initial.startMaterial)
  const [colorTheme, changeColorTheme] = useState(initial.colorTheme)
  useEffect(() => { changeLocale(null) }, [pathname])
  return <PreferencesContext value={{
    region: initial.region, locale: isStartPath(pathname) ? localeForPath(pathname, initial.region) : legacyLocale ?? initial.locale, theme, themePreference, contentPreference, quickAccess, showFurrySearch, showHomepageEntry, startMaterial, colorTheme,
    setColorTheme: value => {
      const next = readStartColorTheme(value)
      try { save(`gf-start-color-theme-${initial.region}`, next) } catch { /* In-memory preference remains usable. */ }
      changeColorTheme(next)
    },
    setStartMaterial: value => {
      const next = readStartMaterial(value)
      try { save(`gf-start-material-${initial.region}`, next) } catch { /* In-memory preference remains usable. */ }
      changeStartMaterial(next)
    },
    setShowHomepageEntry: value => {
      try { save(`gf-homepage-entry-${initial.region}`, value ? '1' : '0') } catch { /* In-memory preference remains usable. */ }
      changeShowHomepageEntry(value)
    },
    setShowFurrySearch: value => {
      try { save(`gf-furry-search-${initial.region}`, value ? '1' : '0') } catch { /* In-memory preference remains usable. */ }
      changeShowFurrySearch(value)
    },
    setQuickAccess: value => {
      try { save(`gf-quick-access-${initial.region}`, value ? '1' : '0') } catch { /* In-memory preference remains usable. */ }
      changeQuickAccess(value)
    },
    setLocale: (value) => {
      save('gf-locale', value)
      if (isStartPath(pathname)) void navigate({ to: localizedPath(pathname, value, initial.region), resetScroll: false })
      else changeLocale(value) // Existing engineering diagnostics are not business URL routes.
    },
    setTheme: (value) => {
      save('gf-theme', value); changeThemePreference(value)
    },
    setContentPreference: (value) => {
      const next = initial.region === 'INTL' ? value : 'SFW'
      save('gf-content-preference', next); changeContentPreference(next)
    },
  }}>{children}</PreferencesContext>
}

export function useStartPreferences() {
  const value = useContext(PreferencesContext)
  if (!value) throw new Error('StartPreferencesProvider is required')
  return value
}
