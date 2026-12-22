import { createContext, useCallback, useContext, useEffect, useLayoutEffect, useState, type ReactNode } from 'react'
import { readStartColorTheme, type StartColorTheme } from './color-theme'
import { createMaterialPreview } from './material-preview'
import { readMaterialPreferences, readStartMaterial, type MaterialPreferences, type StartMaterial } from './start-materials'
import { browserLocale, type Language, type Locale } from './i18n'

export type { Language, Locale } from './i18n'
export type ThemePreference = 'system' | 'light' | 'dark'

export const positions = [
  'follow', 'top-left', 'top-center', 'top-right', 'middle-left', 'center', 'middle-right',
  'bottom-left', 'bottom-center', 'bottom-right',
] as const
export type QuickPosition = typeof positions[number]
export const corners = ['top-left', 'top-right', 'bottom-left', 'bottom-right'] as const
export type LayoutPreferences = {
  showLogo: boolean
  toolbarPosition: typeof corners[number]
  avatarShape: 'soft-square' | 'circle'
  avatarSize: 'standard' | 'large'
  searchLayout: 'search' | 'search-clock'
  clockFormat: '24h' | '12h'
  searchMode: 'visible' | 'typing' | 'hidden'
  searchPosition: 'upper' | 'center' | 'bottom'
  searchShape: 'rounded' | 'pill'
  searchWidth: 360 | 500 | 600 | 720
  searchHeight: 48 | 56 | 64
  engineDisplay: 'auto' | 'list' | 'dropdown'
  suggestions: boolean
  quickPosition: QuickPosition
  quickLines: 1 | 2 | 3
  quickSize: 36 | 44 | 56
  showNames: boolean
  showAdd: boolean
}

type Preferences = LayoutPreferences & {
  language: Language
  themePreference: ThemePreference
  startMaterial: StartMaterial
  materialPreferences: MaterialPreferences
  colorTheme: StartColorTheme
  showWeather: boolean
  accountButton: 'avatar' | 'settings'
  showHomepageEntry: boolean
  cityId: string | null
  quickAccess: boolean
}

type Context = Omit<Preferences, 'materialPreferences'> & {
  materials: ReturnType<typeof createMaterialPreview>
  commitMaterials: () => void
  preview: boolean
  setLayout: (changes: Partial<LayoutPreferences>) => void
  setQuickAccess: (enabled: boolean) => void
  theme: 'light' | 'dark'
  locale: Locale
  setLanguage: (language: Language) => void
  setTheme: (theme: ThemePreference) => void
  setColorTheme: (value: StartColorTheme) => void
  setStartMaterial: (value: StartMaterial) => void
  setShowWeather: (enabled: boolean) => void
  setAccountButton: (value: Preferences['accountButton']) => void
  setShowHomepageEntry: (value: boolean) => void
  setCityId: (id: string | null) => void
}

export function toolbarPlacement(position: LayoutPreferences['toolbarPosition']) {
  return {
    side: position.startsWith('bottom') ? 'top' : 'bottom',
    align: position.endsWith('left') ? 'start' : 'end',
  } as const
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
    materialPreferences: readMaterialPreferences(value.materialPreferences),
    startMaterial: readStartMaterial(value.startMaterial ?? saved('gf-start-material-INTL')),
    showLogo: value.showLogo !== false,
    toolbarPosition: corners.find(corner => corner === value.toolbarPosition) ?? 'top-right',
    avatarShape: value.avatarShape === 'circle' ? 'circle' : 'soft-square',
    avatarSize: value.avatarSize === 'large' ? 'large' : 'standard',
    searchLayout: value.searchLayout === 'search-clock' ? 'search-clock' : 'search',
    clockFormat: value.clockFormat === '12h' ? '12h' : '24h',
    showWeather: value.showWeather !== false,
    accountButton: value.accountButton === 'settings' ? 'settings' : 'avatar',
    showHomepageEntry: typeof value.showHomepageEntry === 'boolean' ? value.showHomepageEntry : saved('gf-homepage-entry-INTL') !== '0',
    cityId: typeof cityId === 'string' && /^[1-9]\d{0,11}$/.test(cityId) ? cityId : null,
    searchMode: value.searchMode === 'typing' || value.searchMode === 'hidden' ? value.searchMode : 'visible',
    searchPosition: value.searchPosition === 'center' || value.searchPosition === 'bottom' ? value.searchPosition : 'upper',
    searchShape: value.searchShape === 'pill' ? 'pill' : 'rounded',
    searchWidth: value.searchWidth === 360 || value.searchWidth === 600 || value.searchWidth === 720 ? value.searchWidth : 500,
    searchHeight: value.searchHeight === 56 || value.searchHeight === 64 ? value.searchHeight : 48,
    engineDisplay: value.engineDisplay === 'dropdown' || value.engineDisplay === 'list' ? value.engineDisplay : 'auto',
    suggestions: value.suggestions !== false,
    quickPosition: positions.find(position => position === value.quickPosition) ?? 'follow',
    quickLines: value.quickLines === 2 || value.quickLines === 3 ? value.quickLines : 1,
    quickSize: value.quickSize === 36 || value.quickSize === 56 ? value.quickSize : 44,
    showNames: value.showNames !== false,
    showAdd: value.showAdd === true,
    quickAccess: typeof value.quickAccess === 'boolean' ? value.quickAccess : saved('gf-quick-access-INTL') === '1',
  }
}

const dark = matchMedia('(prefers-color-scheme: dark)')

export function StartPreferencesProvider({ preview, children }: { preview: boolean; children: ReactNode }) {
  const [prefs, set] = useState(() => initial(preview))
  const [materials] = useState(() => createMaterialPreview(prefs.materialPreferences))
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
  useLayoutEffect(() => materials.dispose, [materials])
  useLayoutEffect(() => materials.activate(startMaterial, colorTheme), [materials, startMaterial, colorTheme])

  function persist(value: Preferences) {
    if (preview) return
    try { localStorage.setItem(key, JSON.stringify(value)) } catch { /* In-memory changes still work. */ }
  }
  useLayoutEffect(() => {
    persist(prefs)
    const leave = () => {
      const materialPreferences = materials.getValues()
      if (prefs.materialPreferences !== materialPreferences) persist({ ...prefs, materialPreferences })
    }
    window.addEventListener('pagehide', leave)
    return () => window.removeEventListener('pagehide', leave)
  }, [prefs, preview, materials])

  const commitMaterials = useCallback(() => {
    const materialPreferences = materials.commit()
    if (materialPreferences) set(current => ({ ...current, materialPreferences }))
  }, [materials])

  function save(name: string, value: string) {
    if (preview) return
    try {
      document.cookie = name + '=' + value + '; Path=/; Max-Age=31536000; SameSite=Lax' + (location.protocol === 'https:' ? '; Secure' : '')
    } catch { /* In-memory preferences still work. */ }
  }
  const update = (patch: Partial<Preferences>) => set(current => ({ ...current, ...patch }))
  return <PreferencesContext.Provider value={{
    ...prefs, preview, theme, locale, materials, commitMaterials,
    setLanguage: language => {
      if (language === 'browser') setBrowser(browserLocale())
      update({ language })
    },
    setTheme: themePreference => update({ themePreference }),
    setLayout: update,
    setQuickAccess: quickAccess => { save('gf-quick-access-INTL', quickAccess ? '1' : '0'); update({ quickAccess }) },
    setColorTheme: colorTheme => { save('gf-start-color-theme-INTL', colorTheme); update({ colorTheme }) },
    setStartMaterial: startMaterial => { commitMaterials(); save('gf-start-material-INTL', startMaterial); update({ startMaterial }) },
    setShowWeather: showWeather => update({ showWeather }),
    setAccountButton: accountButton => update({ accountButton }),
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
