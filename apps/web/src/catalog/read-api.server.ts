import { priceMarkets, regionCookie, storeRegion } from '../games/markets'
import { getCookie, getRequest, getRequestIP } from '@tanstack/react-start/server'
import { readMainContentPreference } from '../preferences'
import { catalogVisitor, devReadClientHeader, readClientIP, webConfig } from '../web-config.server'

export function catalogRequestVisitor(request: Request) {
  return import.meta.env.DEV
    ? readClientIP(request.headers.get(devReadClientHeader))
    : catalogVisitor(getRequestIP(), request.headers.get('x-forwarded-for'))
}

export async function readCatalogAPI(url: URL, signal: AbortSignal) {
  const { web_read_token: token } = webConfig()
  const mode = readMainContentPreference()
  const headers = new Headers()
  if (mode === 'NSFW') headers.set('X-GoFurry-Content-Mode', mode)
  const visitor = catalogRequestVisitor(getRequest())
  headers.set('Authorization', `Bearer ${token}`)
  if (visitor) headers.set('X-GoFurry-Read-Client', visitor)
  if (/^\/api\/v1\/(?:homepage\/editorial|games\/(?:discovery|rankings|directory|collections\/[^/]+|showcase|random))$/.test(url.pathname)) {
    const locale = url.searchParams.get('locale') === 'zh' ? 'zh' : 'en'
    const markets = priceMarkets(locale, storeRegion(getCookie(regionCookie)), url.searchParams.get('market') ?? undefined)
    url.searchParams.set('regions', markets.join(','))
  }
  const response = await fetch(url, { headers, signal, redirect: 'error' })
  if (response.headers.get('x-gofurry-content-mode') !== mode) {
    await response.body?.cancel()
    throw new Error('Catalog API visibility mismatch')
  }
  return response
}
