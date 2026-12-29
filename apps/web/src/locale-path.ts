export { defaultLocale, localeForPath, localizedPath, type Locale } from '@gofurry/browser/locale-path'

export function isPublicMainPath(pathname: string) {
  return !/^\/(?:start|workspace|lab|status|livez|readyz|api|_serverFn|sitemap\.xml|robots\.txt|llms\.txt)(?:\/|$)/.test(pathname)
}
