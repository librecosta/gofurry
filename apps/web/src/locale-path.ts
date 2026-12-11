export type Locale = 'zh' | 'en'

export function defaultLocale(): Locale { return 'en' }
export function localeForPath(pathname: string): Locale {
  const prefix = pathname.split('/')[1]
  return prefix === 'zh' || prefix === 'en' ? prefix : defaultLocale()
}
export function localizedPath(pathname: string, locale: Locale) {
  const path = pathname.replace(/^\/(?:en|zh)(?=\/|$)/, '') || '/'
  return locale === defaultLocale() ? path : path === '/' ? `/${locale}` : `/${locale}${path}`
}
export function isStartPath(pathname: string) { return /^\/(?:(?:en|zh)\/)?start\/?$/.test(pathname) }
export function isStartGalleryPath(pathname: string) { return /^\/lab\/ui\/start\/?$/.test(pathname) }
export function isPublicMainPath(pathname: string) {
  return !isStartPath(pathname) && !/^\/(?:lab|status|livez|readyz|api|_serverFn|sitemap\.xml|robots\.txt)(?:\/|$)/.test(pathname)
}
