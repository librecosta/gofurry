import { webConfig } from '../web-config.server'
import { readCatalogAPI } from '../catalog/read-api.server'
import type { Locale, Region } from '../locale-path'
import type { MainContentPreference } from '../preferences'
import { criteriaQuery, type Collection, type CollectionList, type Criteria, type Directory, type Home, type Kind } from './data'
import { collectionSummary, count, decodeGameDirectory, editorialLabel, game, list, record, summary } from './contracts'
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

function decode(kind: Kind, value: unknown): Home | Directory | CollectionList | Collection {
  if (kind === 'directory') return decodeGameDirectory(value)
  if (kind === 'collections' && list(value, collectionSummary) && 'total' in value && count(value.total) && value.total >= value.items.length)
    return { ...value, total: value.total }
  if (kind === 'members' && summary(value) && 'member_count' in value && count(value.member_count) && 'members' in value && list(value.members, game))
    return { ...value, member_count: value.member_count, members: value.members }
  if (kind === 'home' && record(value) &&
      (['recent','upcoming','released','offers','free','trending'] as const).every(key => Array.isArray(value[key]) && value[key].every(game)) &&
      Array.isArray(value.genres) && value.genres.length <= 8 && value.genres.every(editorialLabel) &&
      Array.isArray(value.resources) && value.resources.length <= 12 && value.resources.every(resource) &&
      Array.isArray(value.collections) && value.collections.every(summary) &&
      Array.isArray(value.news) && value.news.every(news)) return value as Home
  throw new Error('Invalid game channel response')
}

export async function readGames(kind: Kind, locale: Locale, region: Region, criteria: Criteria, signal: AbortSignal,
  { id, limit, contentMode = 'SFW' }: { id?: string; limit?: number; contentMode?: MainContentPreference } = {}) {
  if ((webConfig().region) !== region) throw new Error('Game deployment mismatch')
  const resource = kind === 'members' ? 'collections/' + id : kind === 'home' ? 'discovery' : kind
  const url = new URL('/api/v1/games/' + resource, webConfig().api_origin)
  url.search = criteriaQuery(criteria)
  url.searchParams.set('locale', locale)
  if (limit !== undefined) url.searchParams.set('limit', String(limit))
  const headers = contentMode === 'NSFW' ? { 'X-GoFurry-Content-Mode': contentMode } : undefined
  const response = await readCatalogAPI(url, AbortSignal.any([signal, AbortSignal.timeout(3000)]), headers)
  if (response.headers.get('x-gofurry-region') !== region || response.headers.get('x-gofurry-content-mode') !== contentMode) {
    await response.body?.cancel()
    throw new Error('Game API region or visibility mismatch')
  }
  if (!response.ok) {
    await response.body?.cancel()
    if (response.status === 400) return { state: 'invalid' } as const
    if (response.status === 404 && kind === 'members') return { state: 'missing' } as const
    throw new Error('Game API unavailable')
  }
  return { state: 'ready', data: decode(kind, await response.json()) } as const
}
