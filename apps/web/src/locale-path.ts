export type Locale = 'zh' | 'en'

export function defaultLocale(): Locale { return 'en' }
export function localeForPath(pathname: string): Locale {
  const prefix = pathname.split('/')[1]
  return prefix === 'zh' || prefix === 'en' ? prefix : defaultLocale()
}
export function localizedPath(pathname: string, locale: Locale) {
  const path = pathname.replace(/^\/(?:en|zh)(?=\/|$)/, '') || '/'
  if (path === '/start/' || path === '/start') return '/start/'
  if (path === '/workspace/' || path === '/workspace') return '/workspace/'
  return locale === defaultLocale() ? path : path === '/' ? `/${locale}` : `/${locale}${path}`
}
export function isPublicMainPath(pathname: string) {
  return !/^\/(?:start|workspace|lab|status|livez|readyz|api|_serverFn|sitemap\.xml|robots\.txt)(?:\/|$)/.test(pathname)
}
