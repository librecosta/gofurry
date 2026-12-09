import { readCatalogAPI } from './read-api.server'
import { readMainContentPreference } from '../preferences'
import { webConfig } from '../web-config.server'

type Resource = 'games/showcase' | 'games/random' | 'games/directory' | 'games/collections' | 'games/rankings/players' | 'games/rankings/market' | 'advertising'

export async function relayOverviewRead(request: Request, resource: Resource) {
  const headers = new Headers({ 'Cache-Control': 'no-store' })
  const query = new URL(request.url).search
  const collections = resource === 'games/collections'
  const pagedCatalog = collections || resource === 'games/directory'
  if (query.length > (pagedCatalog ? 6000 : 2400)) return new Response(null, { status: 400, headers })
  try {
    const { api_origin, region } = webConfig()
    const mode = collections ? readMainContentPreference(region) : 'SFW'
    if (collections && region === 'INTL') headers.set('Vary', 'Cookie')
    if (mode === 'NSFW') headers.set('Cache-Control', 'private, no-store')
    const url = new URL('/api/v1/' + resource, api_origin)
    url.search = query
    const requestHeaders = mode === 'NSFW' ? { 'X-GoFurry-Content-Mode': mode } : undefined
    const response = await readCatalogAPI(url, AbortSignal.any([request.signal, AbortSignal.timeout(3000)]), requestHeaders)
    if (response.headers.get('X-GoFurry-Region') !== region || response.headers.get('X-GoFurry-Content-Mode') !== mode) {
      await response.body?.cancel()
      return new Response(null, { status: 503, headers })
    }
    if (!response.ok) {
      await response.body?.cancel()
      const retry = response.headers.get('Retry-After')
      if (retry) headers.set('Retry-After', retry)
      const status = [400,404,429].includes(response.status) ? response.status : 503
      return new Response(null, { status, headers })
    }
    headers.set('Content-Type', 'application/json')
    if (pagedCatalog) {
      headers.set('X-GoFurry-Region', region)
      headers.set('X-GoFurry-Content-Mode', mode)
    }
    return new Response(response.body, { headers })
  } catch {
    return new Response(null, { status: 503, headers })
  }
}
