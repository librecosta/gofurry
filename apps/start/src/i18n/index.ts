export type Language = 'browser' | 'en' | 'zh-Hans'
// The existing catalog and weather contracts use short language codes.
export type Locale = 'en' | 'zh'

export function browserLocale(): Locale {
  const languages = navigator.languages?.length ? navigator.languages : [navigator.language]
  for (const language of languages) {
    const primary = language.toLowerCase().split('-')[0]
    if (primary === 'zh') return 'zh'
    if (primary === 'en') return 'en'
  }
  return 'en'
}
