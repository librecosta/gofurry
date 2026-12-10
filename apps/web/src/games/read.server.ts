import { webConfig } from '../web-config.server'
import { readCatalogAPI } from '../catalog/read-api.server'
import type { Locale, Region } from '../locale-path'
import { criteriaQuery, type Collection, type CollectionList, type Criteria, type Directory, type Home, type Kind } from './data'
import { decodeCollection, decodeCollectionList, decodeGameDirectory, editorialLabel, game, record, summary } from './contracts'
import { storyURL } from './profile-data'
import type { ShowcaseSlide } from './game-showcase'
import type { Delivery } from '../advertising/delivery'
import { relayOverviewRead } from '../catalog/game-overview-relay.server'

export { editorialLabel, gameCardSummary } from './contracts'

async function readOverviewResource<T>(request: Request, locale: Locale, resource: 'advertising' | 'games/showcase'): Promise<T[]> {
  const url = new URL('/api/v1/' + resource, request.url)
  url.searchParams.set('locale', locale)
  if (resource === 'advertising') url.searchParams.set('placements', 'games.overview.sidebar')
  const signal = AbortSignal.any([request.signal, AbortSignal.timeout(resource === 'advertising' ? 1000 : 2300)])
  const response = await relayOverviewRead(new Request(url, { signal }), resource)
  if (!response.ok) return []
  try {
    return await response.json() as T[]
  } catch {
    return []
  }
}

export async function readOverviewPromotions(request: Request, locale: Locale) {
  const [advertising, showcase] = await Promise.all([
    readOverviewResource<Delivery>(request, locale, 'advertising'),
    readOverviewResource<ShowcaseSlide>(request, locale, 'games/showcase'),
  ])
  return { advertising, showcase }
}

function news(value: unknown) {
  if (!summary(value) || !('app_id' in value) || typeof value.app_id !== 'string' || !/^[1-9]\d{0,9}$/.test(value.app_id) ||
      !('title' in value) || typeof value.title !== 'string' || !value.title.trim() ||
      !('gid' in value) || typeof value.gid !== 'string' || !('published_at' in value) || typeof value.published_at !== 'string' ||
      !Number.isFinite(Date.parse(value.published_at)) || !('url' in value) || typeof value.url !== 'string' ||
      ('author' in value && typeof value.author !== 'string') || ('cover_url' in value && typeof value.cover_url !== 'string')) return false
  return storyURL({ app_id: value.app_id, url: value.url }) !== undefined
}

function resource(value: unknown): boolean {
  if (!record(value) || typeof value.name !== 'string' || !value.name.trim() || typeof value.url !== 'string') return false
  try {
    const url = new URL(value.url)
    return (url.protocol === 'https:' || url.protocol === 'http:') && !url.username && !url.password
  } catch {
    return false
  }
}

function decode(kind: Kind, value: unknown, view: Criteria['view']): Home | Directory | CollectionList | Collection {
  if (kind === 'directory') return decodeGameDirectory(value)
  if (kind === 'collections') return decodeCollectionList(value)
  if (kind === 'members') {
    const collection = decodeCollection(value)
    if ((view === 'timeline') !== (collection.as_of_date !== undefined)) throw new Error('Invalid game collection view')
    return collection
  }
  if (kind === 'home' && record(value) &&
      (['recent','upcoming','released','offers','free','trending'] as const).every(key => Array.isArray(value[key]) && value[key].every(game)) &&
      Array.isArray(value.genres) && value.genres.length <= 8 && value.genres.every(editorialLabel) &&
      Array.isArray(value.resources) && value.resources.length <= 12 && value.resources.every(resource) &&
      Array.isArray(value.collections) && value.collections.every(summary) &&
      Array.isArray(value.news) && value.news.every(news)) return value as Home
  throw new Error('Invalid game channel response')
}

export async function readGames(kind: Kind, locale: Locale, region: Region, criteria: Criteria, signal: AbortSignal,
  { id, limit, homepage }: { id?: string; limit?: number; homepage?: boolean } = {}) {
  if ((webConfig().region) !== region) throw new Error('Game deployment mismatch')
  const resource = kind === 'members' ? 'collections/' + id : kind === 'home' ? 'discovery' : kind
  const url = new URL('/api/v1/games/' + resource, webConfig().api_origin)
  url.search = criteriaQuery(criteria)
  url.searchParams.set('locale', locale)
  if (kind === 'home' && homepage) url.searchParams.set('view', 'homepage')
  if (limit !== undefined) url.searchParams.set('limit', String(limit))
  const response = await readCatalogAPI(url, AbortSignal.any([signal, AbortSignal.timeout(3000)]))
  if (!response.ok) {
    await response.body?.cancel()
    if (response.status === 400) return { state: 'invalid' } as const
    if (response.status === 404 && kind === 'members') return { state: 'missing' } as const
    throw new Error('Game API unavailable')
  }
  return { state: 'ready', data: decode(kind, await response.json(), criteria.view) } as const
}
