import { publicOrigin } from '../catalog/public-origin.server'
import { createContext, useContext, useEffect, useState, type ReactNode } from 'react'
import { useNavigate, useRouterState } from '@tanstack/react-router'
import { createServerFn } from '@tanstack/react-start'
import { getCookie, setResponseHeader } from '@tanstack/react-start/server'
import { isStartPath, localeForPath, localizedPath, type Locale } from '../locale-path'

import { readTheme, remember, useSystemTheme, type ThemePreference } from '../appearance'
import { readStartColorTheme, type StartColorTheme } from './color-theme'
import { readStartMaterial, type StartMaterial } from './start-materials'
import { previewSearchPlatforms } from './search-preview.server'
import type { Platform } from './search-platforms'
export type { Locale } from '../locale-path'
export type { ThemePreference } from '../appearance'

export type ContentPreference = 'SFW' | 'NSFW'
export type StartPreferences = {  locale: Locale; themePreference: ThemePreference; contentPreference: ContentPreference; restrictedSearch: readonly Platform[]; quickAccess: boolean; showFurrySearch: boolean; showHomepageEntry: boolean; startMaterial: StartMaterial; colorTheme: StartColorTheme }

export const readStartPreferences = createServerFn({ method: 'GET' }).validator((pathname: string) => {
  if (typeof pathname !== 'string' || pathname.length > 2048) throw new Error('Invalid pathname')
  return pathname
}).handler(({ data: pathname }): StartPreferences & { origin: string } => {
  setResponseHeader('Cache-Control', 'private, no-store')
  setResponseHeader('Vary', 'Cookie')
  const locale = getCookie('gf-locale')
  const themePreference = readTheme(getCookie('gf-theme'))
  const restrictedSearch = previewSearchPlatforms()
  return {
    origin: publicOrigin(),
    locale: isStartPath(pathname) ? localeForPath(pathname) : locale === 'zh' || locale === 'en' ? locale : 'en',
    themePreference,
    quickAccess: getCookie(`gf-quick-access-INTL`) === '1',
    showFurrySearch: getCookie(`gf-furry-search-INTL`) !== '0',
    showHomepageEntry: getCookie(`gf-homepage-entry-INTL`) !== '0',
    startMaterial: readStartMaterial(getCookie(`gf-start-material-INTL`)),
    colorTheme: readStartColorTheme(getCookie(`gf-start-color-theme-INTL`)),
    restrictedSearch,
    contentPreference: restrictedSearch.length && getCookie('gf-content-preference') === 'NSFW' ? 'NSFW' : 'SFW',
  }
})

type Context = StartPreferences & { preview: boolean; theme: 'light' | 'dark' } & { setLocale: (locale: Locale) => void; setTheme: (theme: ThemePreference) => void; setContentPreference: (value: ContentPreference) => void; setQuickAccess: (value: boolean) => void; setShowFurrySearch: (value: boolean) => void; setShowHomepageEntry: (value: boolean) => void; setStartMaterial: (value: StartMaterial) => void; setColorTheme: (value: StartColorTheme) => void }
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
    preview,
    locale: isStartPath(pathname) ? localeForPath(pathname) : legacyLocale ?? initial.locale, theme, themePreference, contentPreference, restrictedSearch: initial.restrictedSearch, quickAccess, showFurrySearch, showHomepageEntry, startMaterial, colorTheme,
    setColorTheme: value => {
      const next = readStartColorTheme(value)
      try { save(`gf-start-color-theme-INTL`, next) } catch { /* In-memory preference remains usable. */ }
      changeColorTheme(next)
    },
    setStartMaterial: value => {
      const next = readStartMaterial(value)
      try { save(`gf-start-material-INTL`, next) } catch { /* In-memory preference remains usable. */ }
      changeStartMaterial(next)
    },
    setShowHomepageEntry: value => {
      try { save(`gf-homepage-entry-INTL`, value ? '1' : '0') } catch { /* In-memory preference remains usable. */ }
      changeShowHomepageEntry(value)
    },
    setShowFurrySearch: value => {
      try { save(`gf-furry-search-INTL`, value ? '1' : '0') } catch { /* In-memory preference remains usable. */ }
      changeShowFurrySearch(value)
    },
    setQuickAccess: value => {
      try { save(`gf-quick-access-INTL`, value ? '1' : '0') } catch { /* In-memory preference remains usable. */ }
      changeQuickAccess(value)
    },
    setLocale: (value) => {
      save('gf-locale', value)
      if (isStartPath(pathname)) void navigate({ to: localizedPath(pathname, value), resetScroll: false })
      else changeLocale(value) // Existing engineering diagnostics are not business URL routes.
    },
    setTheme: (value) => {
      save('gf-theme', value); changeThemePreference(value)
    },
    setContentPreference: (value) => {
      if (!initial.restrictedSearch.length) return
      save('gf-content-preference', value)
      changeContentPreference(value)
    },
  }}>{children}</PreferencesContext>
}

export function useStartPreferences() {
  const value = useContext(PreferencesContext)
  if (!value) throw new Error('StartPreferencesProvider is required')
  return value
}
