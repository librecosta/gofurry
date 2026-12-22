import { createContext, useContext, useEffect, useLayoutEffect, useState, type ReactNode } from 'react'
import { readStartColorTheme, type StartColorTheme } from './color-theme'
import { readStartMaterial, type StartMaterial } from './start-materials'
import { browserLocale, type Language, type Locale } from './i18n'
import type { Platform } from './search-platforms'

export type ContentPreference = 'SFW' | 'NSFW'
export type { Language, Locale } from './i18n'
export type ThemePreference = 'system' | 'light' | 'dark'

type Preferences = {
  language: Language
  themePreference: ThemePreference
  startMaterial: StartMaterial
  colorTheme: StartColorTheme
  showHomepageEntry: boolean
  cityId: string | null
  quickAccess: boolean
  showFurrySearch: boolean
}

type Context = Preferences & {
  preview: boolean
  restrictedSearch: readonly Platform[]
  contentPreference: ContentPreference
  setContentPreference: (value: ContentPreference) => void
  setQuickAccess: (enabled: boolean) => void
  setShowFurrySearch: (enabled: boolean) => void
  theme: 'light' | 'dark'
  locale: Locale
  setLanguage: (language: Language) => void
  setTheme: (theme: ThemePreference) => void
  setColorTheme: (value: StartColorTheme) => void
  setStartMaterial: (value: StartMaterial) => void
  setShowHomepageEntry: (value: boolean) => void
  setCityId: (id: string | null) => void
}

const key = 'gofurry.start.preferences.v1'
const PreferencesContext = createContext<Context | null>(null)

const cityKey = 'gf-weather-city:INTL'

function cookie(name: string) {
  try { return document.cookie.split('; ').find(pair => pair.startsWith(name + '='))?.slice(name.length + 1) }
  catch { return undefined }
}

function initial(preview: boolean): Preferences {
  let value: Partial<Preferences> = {}
  let city: string | null = null
  if (!preview) {
    try {
      city = localStorage.getItem(cityKey)
      value = JSON.parse(localStorage.getItem(key) ?? '{}') ?? {}
    } catch { /* Use defaults. */ }
  }
  const saved = (name: string) => preview ? undefined : cookie(name)
  const theme = value.themePreference ?? saved('gf-theme')
  const cityId = value.cityId === undefined ? city : value.cityId
  return {
    language: preview ? 'en' : value.language === 'zh-Hans' || value.language === 'en' ? value.language
      : 'browser',
    themePreference: theme === 'dark' || theme === 'light' ? theme : 'system',
    colorTheme: readStartColorTheme(value.colorTheme ?? saved('gf-start-color-theme-INTL')),
    startMaterial: readStartMaterial(value.startMaterial ?? saved('gf-start-material-INTL')),
    showHomepageEntry: typeof value.showHomepageEntry === 'boolean' ? value.showHomepageEntry : saved('gf-homepage-entry-INTL') !== '0',
    cityId: typeof cityId === 'string' && /^[1-9]\d{0,11}$/.test(cityId) ? cityId : null,
    quickAccess: typeof value.quickAccess === 'boolean' ? value.quickAccess : saved('gf-quick-access-INTL') === '1',
    showFurrySearch: typeof value.showFurrySearch === 'boolean' ? value.showFurrySearch : saved('gf-furry-search-INTL') !== '0',
  }
}

// Only Web's loopback preview includes these destinations. This is separate
// from the product's signed content confirmation.
const previewCatalog: Platform[] = JSON.parse(document.getElementById('start-preview')?.textContent ?? '[]')

const dark = matchMedia('(prefers-color-scheme: dark)')

export function StartPreferencesProvider({ preview, children }: { preview: boolean; children: ReactNode }) {
  const [prefs, set] = useState(() => initial(preview))
  const restrictedSearch = preview ? [] : previewCatalog
  const [contentPreference, setContent] = useState<ContentPreference>(() =>
    restrictedSearch.length && cookie('gf-content-preference') === 'NSFW' ? 'NSFW' : 'SFW')
  const [systemDark, setSystemDark] = useState(dark.matches)
  const [browser, setBrowser] = useState(() => !preview && cookie('gf-start-zh') === '1' ? 'zh' : browserLocale())
  const { themePreference, language, colorTheme, startMaterial } = prefs
  const theme = themePreference === 'system' ? systemDark ? 'dark' : 'light' : themePreference
  const locale = language === 'browser' ? browser : language === 'zh-Hans' ? 'zh' : 'en'

  useEffect(() => {
    const appearance = () => setSystemDark(dark.matches)
    const language = () => setBrowser(browserLocale())
    dark.addEventListener('change', appearance)
    window.addEventListener('languagechange', language)
    return () => {
      dark.removeEventListener('change', appearance)
      window.removeEventListener('languagechange', language)
    }
  }, [])
  useLayoutEffect(() => {
    const root = document.documentElement
    root.lang = locale === 'zh' ? 'zh-Hans' : 'en'
    document.title = import.meta.env.DEV && preview ? 'Start UI Gallery - GoFurry' : locale === 'zh'
      ? 'GoFurry Start - 兽圈浏览器起始页与搜索' : 'GoFurry Start - Furry Start Page & Search'
    Object.assign(root.dataset, { themePreference, theme, startColorTheme: colorTheme, startMaterial })
  }, [locale, theme, themePreference, colorTheme, startMaterial])
  useEffect(() => {
    if (!preview) {
      try { localStorage.setItem(key, JSON.stringify(prefs)) } catch { /* In-memory changes still work. */ }
    }
  }, [prefs, preview])

  function save(name: string, value: string) {
    if (preview) return
    try {
      document.cookie = name + '=' + value + '; Path=/; Max-Age=31536000; SameSite=Lax' + (location.protocol === 'https:' ? '; Secure' : '')
    } catch { /* In-memory preferences still work. */ }
  }
  const update = (patch: Partial<Preferences>) => set(current => ({ ...current, ...patch }))
  return <PreferencesContext.Provider value={{
    ...prefs, preview, theme, locale,
    setLanguage: language => {
      if (language === 'browser') setBrowser(browserLocale())
      update({ language })
    },
    setTheme: themePreference => update({ themePreference }),
    restrictedSearch, contentPreference,
    setContentPreference: value => {
      if (!restrictedSearch.length) return
      save('gf-content-preference', value)
      setContent(value)
    },
    setQuickAccess: quickAccess => { save('gf-quick-access-INTL', quickAccess ? '1' : '0'); update({ quickAccess }) },
    setShowFurrySearch: showFurrySearch => { save('gf-furry-search-INTL', showFurrySearch ? '1' : '0'); update({ showFurrySearch }) },
    setColorTheme: colorTheme => { save('gf-start-color-theme-INTL', colorTheme); update({ colorTheme }) },
    setStartMaterial: startMaterial => { save('gf-start-material-INTL', startMaterial); update({ startMaterial }) },
    setShowHomepageEntry: showHomepageEntry => { save('gf-homepage-entry-INTL', showHomepageEntry ? '1' : '0'); update({ showHomepageEntry }) },
    setCityId: cityId => {
      if (!preview) {
        try { if (cityId) localStorage.setItem(cityKey, cityId); else localStorage.removeItem(cityKey) } catch { /* Optional. */ }
      }
      update({ cityId })
    },
  }}>{children}</PreferencesContext.Provider>
}

export function useStartPreferences() {
  const context = useContext(PreferencesContext)
  if (!context) throw new Error('StartPreferencesProvider is required')
  return context
}
