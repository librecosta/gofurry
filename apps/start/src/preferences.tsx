import { createContext, useCallback, useContext, useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import { readStartColorTheme, type StartColorTheme } from './color-theme'
import { useStartToast } from './ui/toast'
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
  storageWarning: () => void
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

function cookie(name: string) {
  try { return document.cookie.split('; ').find(pair => pair.startsWith(name + '='))?.slice(name.length + 1) }
  catch { return undefined }
}

function readPreferences(): Partial<Preferences> | undefined {
  // Missing or invalid data can be replaced. An inaccessible snapshot cannot.
  let raw
  try { raw = localStorage.getItem(key) } catch { return undefined }
  if (!raw) return {}
  try { return JSON.parse(raw) ?? {} } catch { return {} }
}

function initial(value: Partial<Preferences>, preview: boolean): Preferences {
  const { themePreference: theme, cityId } = value
  return {
    language: preview ? 'en' : value.language === 'zh-Hans' || value.language === 'en' ? value.language
      : 'browser',
    themePreference: theme === 'dark' || theme === 'light' ? theme : 'system',
    colorTheme: readStartColorTheme(value.colorTheme),
    materialPreferences: readMaterialPreferences(value.materialPreferences),
    startMaterial: readStartMaterial(value.startMaterial),
    showLogo: value.showLogo !== false,
    toolbarPosition: corners.find(corner => corner === value.toolbarPosition) ?? 'top-right',
    avatarShape: value.avatarShape === 'circle' ? 'circle' : 'soft-square',
    avatarSize: value.avatarSize === 'large' ? 'large' : 'standard',
    searchLayout: value.searchLayout === 'search-clock' ? 'search-clock' : 'search',
    clockFormat: value.clockFormat === '12h' ? '12h' : '24h',
    showWeather: value.showWeather !== false,
    accountButton: value.accountButton === 'settings' ? 'settings' : 'avatar',
    showHomepageEntry: value.showHomepageEntry !== false,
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
    quickAccess: value.quickAccess === true,
  }
}

const dark = matchMedia('(prefers-color-scheme: dark)')

export function StartPreferencesProvider({ preview, children }: { preview: boolean; children: ReactNode }) {
  const [prefs, set] = useState(() => initial(preview ? {} : readPreferences() ?? {}, preview))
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
    if (import.meta.env.DEV && preview) document.title = 'Start UI Gallery - GoFurry'
    Object.assign(root.dataset, { themePreference, theme, startColorTheme: colorTheme, startMaterial })
  }, [locale, theme, themePreference, colorTheme, startMaterial])
  useLayoutEffect(() => materials.dispose, [materials])
  useLayoutEffect(() => materials.activate(startMaterial, colorTheme), [materials, startMaterial, colorTheme])

  const toast = useStartToast()
  const warned = useRef(false)
  const storageWarning = () => {
    if (warned.current || preview) return
    warned.current = true
    toast(locale === 'zh' ? '无法保存到本机，更改仅在本次使用中有效' : 'Could not save locally. Changes only apply to this session.', 'error')
  }
  const previousMaterials = useRef(prefs.materialPreferences)
  const update = (patch: Partial<Preferences>) => {
    set(current => ({ ...current, ...patch }))
    if (preview) return
    const saved = readPreferences()
    if (!saved) return storageWarning()
    const latest = initial(saved, false)
    const next = { ...latest, ...patch }
    if (patch.materialPreferences) {
      // A drag changes individual controls, not all five values across tabs.
      const before = previousMaterials.current
      const after = patch.materialPreferences
      const merged = latest.materialPreferences
      for (const glass of ['frosted', 'liquid', 'transparent'] as const) {
        if (after[glass].transparency !== before[glass].transparency) merged[glass].transparency = after[glass].transparency
      }
      if (after.frosted.blur !== before.frosted.blur) merged.frosted.blur = after.frosted.blur
      if (after.liquid.refraction !== before.liquid.refraction) merged.liquid.refraction = after.liquid.refraction
      next.materialPreferences = merged
      previousMaterials.current = after
    }
    try { localStorage.setItem(key, JSON.stringify(next)) } catch { storageWarning() }
  }
  const commitMaterials = useCallback(() => {
    const materialPreferences = materials.commit()
    if (materialPreferences) update({ materialPreferences })
  }, [materials, locale])
  useLayoutEffect(() => {
    window.addEventListener('pagehide', commitMaterials)
    return () => window.removeEventListener('pagehide', commitMaterials)
  }, [commitMaterials])

  return <PreferencesContext.Provider value={{
    ...prefs, preview, storageWarning, theme, locale, materials, commitMaterials,
    setLanguage: language => {
      if (language === 'browser') setBrowser(browserLocale())
      update({ language })
    },
    setTheme: themePreference => update({ themePreference }),
    setLayout: update,
    setQuickAccess: quickAccess => update({ quickAccess }),
    setColorTheme: colorTheme => update({ colorTheme }),
    setStartMaterial: startMaterial => { commitMaterials(); update({ startMaterial }) },
    setShowWeather: showWeather => update({ showWeather }),
    setAccountButton: accountButton => update({ accountButton }),
    setShowHomepageEntry: showHomepageEntry => update({ showHomepageEntry }),
    setCityId: cityId => update({ cityId }),
  }}>{children}</PreferencesContext.Provider>
}

export function useStartPreferences() {
  const context = useContext(PreferencesContext)
  if (!context) throw new Error('StartPreferencesProvider is required')
  return context
}
