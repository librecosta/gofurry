import { webConfig } from './web-config.server'
import { createContext, useContext, useState, type ReactNode } from 'react'
import { createServerFn } from '@tanstack/react-start'
import { getCookie, setResponseHeader } from '@tanstack/react-start/server'
import { defaultLocale, isCatalogPath, localeForPath, type Locale, type Region } from './locale-path'
import { readTheme, remember, useSystemTheme, type Theme, type ThemePreference } from './appearance'

type MainPreferences = { region: Region; locale: Locale; themePreference: ThemePreference }

export const readMainPreferences = createServerFn({ method: 'GET' }).validator((pathname: string) => {
  if (typeof pathname !== 'string' || pathname.length > 2048) throw new Error('Invalid pathname')
  return pathname
}).handler(({ data: pathname }): MainPreferences => {
  const region = webConfig().region
  if (isCatalogPath(pathname)) return { region, locale: localeForPath(pathname, region), themePreference: 'system' }
  setResponseHeader('Cache-Control', 'private, no-store')
  setResponseHeader('Vary', 'Cookie')
  const locale = getCookie('gf-locale')
  return { region, locale: locale === 'zh' || locale === 'en' ? locale : defaultLocale(region), themePreference: readTheme(getCookie('gf-main-theme')) }
})

type Context = MainPreferences & { theme: Theme; setLocale: (locale: Locale) => void; setTheme: (theme: ThemePreference) => void }
const PreferencesContext = createContext<Context | null>(null)

export function MainPreferencesProvider({ initial, catalog, children }: { initial: MainPreferences; catalog: boolean; children: ReactNode }) {
  const [locale, changeLocale] = useState(initial.locale)
  const [themePreference, changeThemePreference] = useState(initial.themePreference)
  const preference = catalog ? 'system' : themePreference
  const theme = useSystemTheme(preference)
  return <PreferencesContext value={{ region: initial.region, locale: catalog ? initial.locale : locale, theme, themePreference: preference,
    setLocale: value => { remember('gf-locale', value); changeLocale(value) },
    setTheme: value => { remember('gf-main-theme', value); changeThemePreference(value) },
  }}>{children}</PreferencesContext>
}

export function usePreferences() {
  const value = useContext(PreferencesContext)
  if (!value) throw new Error('MainPreferencesProvider is required')
  return value
}

const messages = {
  zh: { interact: '验证交互', title: '基础交互检查', description: '支持键盘、焦点与主题偏好。', close: '关闭', disabled: '禁用状态', status: '运行状态', back: '返回', theme: '主题', language: '语言', search: '搜索网络' },
  en: { interact: 'Check interaction', title: 'Interaction check', description: 'Keyboard, focus and theme preferences.', close: 'Close', disabled: 'Disabled', status: 'Runtime status', back: 'Back', theme: 'Theme', language: 'Language', search: 'Search the web' },
}
export function useMessages() { return messages[usePreferences().locale] }
