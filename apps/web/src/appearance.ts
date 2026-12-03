import { useEffect, useState } from 'react'

export type Theme = 'light' | 'dark'
export type ThemePreference = Theme | 'system'

export function readTheme(value: unknown): ThemePreference {
  return value === 'dark' || value === 'light' ? value : 'system'
}

export function useSystemTheme(preference: ThemePreference) {
  const [system, setSystem] = useState<Theme>('light')
  useEffect(() => {
    if (preference !== 'system') return
    const media = matchMedia('(prefers-color-scheme: dark)')
    const change = () => setSystem(media.matches ? 'dark' : 'light')
    change()
    media.addEventListener('change', change)
    return () => media.removeEventListener('change', change)
  }, [preference])
  return preference === 'system' ? system : preference
}

export function remember(name: string, value: string) {
  document.cookie = name + '=' + value + '; Path=/; Max-Age=31536000; SameSite=Lax' + (location.protocol === 'https:' ? '; Secure' : '')
}
