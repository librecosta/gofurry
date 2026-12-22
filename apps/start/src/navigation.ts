import type { Locale } from './i18n'

// The standalone Vite ports only serve the canvas. Integrated and deployed
// pages already share the main site's origin.
export function mainLink(path: string, locale: Locale) {
  const url = new URL((locale === 'zh' ? '/zh' + (path === '/' ? '' : path) : path), location.origin)
  if (url.hostname === '127.0.0.1' && ['17323', '17325'].includes(url.port)) {
    url.port = '17320'
    return url.href
  }
  return url.pathname + url.search + url.hash
}
