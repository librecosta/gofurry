const messages = {
  en: { title: 'GoFurry Start' },
  'zh-Hans': { title: 'GoFurry Start' },
}

type Locale = keyof typeof messages

function preferredLocale(languages: readonly string[]): Locale {
  for (const language of languages) {
    const primary = language.toLowerCase().split('-')[0]
    if (primary === 'zh') return 'zh-Hans'
    if (primary === 'en') return 'en'
  }
  return 'en'
}

export function initializeLanguage() {
  const locale = preferredLocale(navigator.languages.length ? navigator.languages : [navigator.language])
  document.documentElement.lang = locale
  document.title = messages[locale].title
}
