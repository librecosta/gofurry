import { parseURL } from '../../external-url'

export const siteQueryInputLimit = 2048
export const siteQueryEncodedLimit = 12288

export function normalizeSiteQuery(value: unknown) {
  if (typeof value !== 'string') return ''
  const text = value.replace(/[\p{Cc}\uFFFD]/gu, '').trim()
  const explicit = /^https?:\/\//i.test(text)
  const address = explicit || /^[^\s/?#]*[.\[]/.test(text) && !/\s/.test(text)
  if (address) {
    const url = parseURL(explicit ? text : `https://${text}`)
    if (url && !url.username && !url.password && !url.hash) {
      return new TextEncoder().encode(text).length <= siteQueryInputLimit ? text : ''
    }
  }
  return Array.from(text).slice(0, 80).join('')
}
