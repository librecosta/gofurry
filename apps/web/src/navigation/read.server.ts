import { webConfig } from '../web-config.server'
import { readCatalogAPI } from '../catalog/read-api.server'
import type { Locale, Region } from '../locale-path'
import { apiQuery, decodeDirectory, decodeHome, decodeRandomSites, decodeSiteSearch, directoryPageSize, normalizeCriteria, type Criteria } from './data'
import { siteQueryEncodedLimit } from '../main/search/query'

const unavailable = () => new Response(null, { status: 503, headers: { 'Cache-Control': 'no-store' } })
function relayReadError(response: Response) {
  const headers = new Headers({ 'Cache-Control': 'no-store' })
  if (response.status === 429) {
    const retry = response.headers.get('Retry-After')
    if (retry) headers.set('Retry-After', retry)
    return new Response(null, { status: 429, headers })
  }
  return response.status === 400 ? new Response(null, { status: 400, headers }) : unavailable()
}
const queryKeys = ['q', 'category', 'tags', 'languages', 'sort', 'locale', 'cursor', 'page_size', 'operating_status']

export function navigationRegion(): Region {
  const region = webConfig().region
  if (region !== 'CN' && region !== 'INTL') throw new Error('Invalid Sites deployment')
  return region
}

export async function navigationAPI(path: 'discovery' | 'directory' | 'random' | 'search', query: string, signal?: AbortSignal) {
  const base = webConfig().api_origin
  const url = new URL('/api/v1/sites/' + path, base)
  url.search = query
  const deadline = AbortSignal.timeout(3000)
  const response = await readCatalogAPI(url, signal ? AbortSignal.any([deadline, signal]) : deadline)
  if (response.headers.get('x-gofurry-region') !== navigationRegion() || response.headers.get('x-gofurry-content-mode') !== 'SFW') {
    await response.body?.cancel()
    throw new Error('Sites deployment mismatch')
  }
  return response
}

export async function readHome(signal?: AbortSignal) {
  const response = await navigationAPI('discovery', '', signal)
  if (!response.ok) { await response.body?.cancel(); throw new Error('Discovery unavailable') }
  return decodeHome(await response.json())
}

export async function readDirectory(criteria: Criteria, locale: Locale, { pageSize, signal }: { pageSize?: number; signal?: AbortSignal } = {}) {
  const response = await navigationAPI('directory', apiQuery(criteria, locale, undefined, pageSize), signal)
  if (response.status === 400) { await response.body?.cancel(); return null }
  if (!response.ok) { await response.body?.cancel(); throw new Error('Directory unavailable') }
  return decodeDirectory(await response.json(), pageSize)
}

export async function readSiteSearch(q: string, locale: Locale, limit: 4 | 12, signal: AbortSignal) {
  const query = new URLSearchParams({ q, locale, limit: String(limit) })
  const response = await navigationAPI('search', query.toString(), signal)
  if (!response.ok) { await response.body?.cancel(); throw new Error('Site search unavailable') }
  return decodeSiteSearch(await response.json(), limit)
}

export async function relayDirectory(request: Request) {
  try {
    const url = new URL(request.url)
    const params = url.searchParams
    const size = params.get('page_size')
    const cursor = params.get('cursor') ?? undefined
    if (url.search.length > siteQueryEncodedLimit || [...params.keys()].some(key => !queryKeys.includes(key) || params.getAll(key).length !== 1) ||
      (cursor !== undefined && !/^[A-Za-z0-9_-]{1,200}$/.test(cursor)) || !['en', 'zh'].includes(params.get('locale') ?? '') ||
      size !== null && size !== String(directoryPageSize)) {
      return new Response(null, { status: 400, headers: { 'Cache-Control': 'no-store' } })
    }
    const criteria = normalizeCriteria(Object.fromEntries(params))
    const pageSize = size === null ? undefined : directoryPageSize
    const response = await navigationAPI('directory', apiQuery(criteria, params.get('locale') as Locale, cursor, pageSize), request.signal)
    if (!response.ok) {
      await response.body?.cancel()
      return relayReadError(response)
    }
    return Response.json(decodeDirectory(await response.json(), pageSize), {
      headers: { 'Cache-Control': 'no-store', 'X-GoFurry-Region': navigationRegion(), 'X-GoFurry-Content-Mode': 'SFW' },
    })
  } catch {
    return unavailable()
  }
}

export async function relayRandomSites(request: Request) {
  try {
    const response = await navigationAPI('random', new URL(request.url).search, request.signal)
    const headers = { 'Cache-Control': 'no-store' }
    if (!response.ok) {
      await response.body?.cancel()
      return relayReadError(response)
    }
    return Response.json({ items: decodeRandomSites(await response.json()) }, { headers })
  } catch {
    return unavailable()
  }
}
