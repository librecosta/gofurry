import { createContext, useContext, useEffect, useLayoutEffect, useState, type ReactNode } from 'react'
import { readStartColorTheme, type StartColorTheme } from './color-theme'
import { readStartMaterial, type StartMaterial } from './start-materials'
import { browserLocale, type Language, type Locale } from './i18n'

export type { Language, Locale } from './i18n'
export type ThemePreference = 'system' | 'light' | 'dark'

type Preferences = {
  language: Language
  themePreference: ThemePreference
  startMaterial: StartMaterial
  colorTheme: StartColorTheme
  showHomepageEntry: boolean
  cityId: string | null
}

type Context = Preferences & {
  preview: boolean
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

function initial(preview: boolean): Preferences {
  let value: Partial<Preferences> = {}
  if (!preview) {
    try { value = JSON.parse(localStorage.getItem(key) ?? '{}') ?? {} } catch { /* Use defaults. */ }
  }
  return {
    language: preview ? 'en' : value.language === 'zh-Hans' || value.language === 'en' ? value.language : 'browser',
    themePreference: value.themePreference === 'dark' || value.themePreference === 'light' ? value.themePreference : 'system',
    colorTheme: readStartColorTheme(value.colorTheme),
    startMaterial: readStartMaterial(value.startMaterial),
    showHomepageEntry: value.showHomepageEntry !== false,
    cityId: typeof value.cityId === 'string' && /^[1-9]\d{0,11}$/.test(value.cityId) ? value.cityId : null,
  }
}

const dark = matchMedia('(prefers-color-scheme: dark)')

export function StartPreferencesProvider({ preview, children }: { preview: boolean; children: ReactNode }) {
  const [prefs, set] = useState(() => initial(preview))
  const [systemDark, setSystemDark] = useState(dark.matches)
  const [browser, setBrowser] = useState(browserLocale)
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
    Object.assign(root.dataset, { themePreference, theme, startColorTheme: colorTheme, startMaterial })
  }, [locale, theme, themePreference, colorTheme, startMaterial])
  useEffect(() => {
    if (!preview) {
      try { localStorage.setItem(key, JSON.stringify(prefs)) } catch { /* In-memory changes still work. */ }
    }
  }, [prefs, preview])

  const update = (patch: Partial<Preferences>) => set(current => ({ ...current, ...patch }))
  return <PreferencesContext.Provider value={{
    ...prefs, preview, theme, locale,
    setLanguage: language => update({ language }),
    setTheme: themePreference => update({ themePreference }),
    setColorTheme: colorTheme => update({ colorTheme }),
    setStartMaterial: startMaterial => update({ startMaterial }),
    setShowHomepageEntry: showHomepageEntry => update({ showHomepageEntry }),
    setCityId: cityId => update({ cityId }),
  }}>{children}</PreferencesContext.Provider>
}

export function useStartPreferences() {
  const context = useContext(PreferencesContext)
  if (!context) throw new Error('StartPreferencesProvider is required')
  return context
}
