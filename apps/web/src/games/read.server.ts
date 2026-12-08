import { webConfig } from '../web-config.server'
import { readCatalogAPI } from '../catalog/read-api.server'
import type { Locale, Region } from '../locale-path'
import { criteriaQuery, editorialCode, publicID, publicSlug, type Collection, type Criteria, type Directory, type EditorialLabel, type Game, type GameCardSummary, type Home, type Kind, type List, type Summary } from './data'
import { storyURL } from './profile-data'
import type { ShowcaseSlide } from './game-showcase'
import type { Delivery } from '../advertising/delivery'
import { relayOverviewRead } from '../catalog/game-overview-relay.server'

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

function record(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === 'object' && !Array.isArray(value)
}

function summary(value: unknown): value is Summary {
  return record(value) && typeof value.public_id === 'string' && publicID.test(value.public_id) &&
    typeof value.slug === 'string' && value.slug.length <= 80 && publicSlug.test(value.slug) &&
    Array.isArray(value.localizations) && value.localizations.length > 0 && value.localizations.length <= 2 &&
    value.localizations.every(item => record(item) && (item.locale === 'en' || item.locale === 'zh') &&
      typeof item.name === 'string' && item.name.length > 0 && (item.summary === undefined || typeof item.summary === 'string'))
}

export function editorialLabel(value: unknown): value is EditorialLabel {
  return record(value) && typeof value.code === 'string' && editorialCode(value.code) &&
    typeof value.name === 'string' && value.name.length > 0
}

export function gameCardSummary(value: unknown): value is GameCardSummary {
  return summary(value) && 'editorial_tags' in value && Array.isArray(value.editorial_tags) &&
    value.editorial_tags.length <= 3 && value.editorial_tags.every(editorialLabel)
}

function game(value: unknown): value is Game {
  return gameCardSummary(value) && 'platforms' in value && Array.isArray(value.platforms) && 'genres' in value && Array.isArray(value.genres) &&
    'systems' in value && Array.isArray(value.systems) && 'release_state' in value &&
    ['released','upcoming','unknown'].some(phase => phase === value.release_state)
}

function news(value: unknown) {
  if (!summary(value) || !('app_id' in value) || typeof value.app_id !== 'string' || !/^[1-9]\d{0,9}$/.test(value.app_id) ||
      !('title' in value) || typeof value.title !== 'string' || !value.title.trim() ||
      !('gid' in value) || typeof value.gid !== 'string' || !('published_at' in value) || typeof value.published_at !== 'string' ||
      !Number.isFinite(Date.parse(value.published_at)) || !('url' in value) || typeof value.url !== 'string' ||
      ('author' in value && typeof value.author !== 'string') || ('cover_url' in value && typeof value.cover_url !== 'string')) return false
  return storyURL({ app_id: value.app_id, url: value.url }) !== undefined
}

function list<T>(value: unknown, isItem: (candidate: unknown) => candidate is T): value is List<T> {
  return record(value) && Array.isArray(value.items) && value.items.length <= 48 && value.items.every(isItem) &&
    (value.after === undefined || (typeof value.after === 'string' && /^[A-Za-z0-9_-]{1,2048}$/.test(value.after)))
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

function decode(kind: Kind, value: unknown): Home | Directory | List<Summary> | Collection {
  if (kind === 'directory' && list(value, game) && 'genre_options' in value && Array.isArray(value.genre_options) &&
    value.genre_options.every(editorialLabel) && 'total' in value && typeof value.total === 'number') return { ...value, total: value.total, genre_options: value.genre_options }
  if (kind === 'collections' && list(value, summary)) return value
  if (kind === 'members' && summary(value) && 'members' in value && list(value.members, game)) return { ...value, members: value.members }
  if (kind === 'home' && record(value) &&
      (['recent','upcoming','released','offers','free','trending'] as const).every(key => Array.isArray(value[key]) && value[key].every(game)) &&
      Array.isArray(value.genres) && value.genres.length <= 8 && value.genres.every(editorialLabel) &&
      Array.isArray(value.resources) && value.resources.length <= 12 && value.resources.every(resource) &&
      Array.isArray(value.collections) && value.collections.every(summary) &&
      Array.isArray(value.news) && value.news.every(news)) return value as Home
  throw new Error('Invalid game channel response')
}

export async function readGames(kind: Kind, locale: Locale, region: Region, criteria: Criteria, signal: AbortSignal,
  { id, limit }: { id?: string; limit?: number } = {}) {
  if ((webConfig().region) !== region) throw new Error('Game deployment mismatch')
  const resource = kind === 'members' ? 'collections/' + id : kind === 'home' ? 'discovery' : kind
  const url = new URL('/api/v1/games/' + resource, webConfig().api_origin)
  url.search = criteriaQuery(criteria)
  url.searchParams.set('locale', locale)
  if (limit !== undefined) url.searchParams.set('limit', String(limit))
  const response = await readCatalogAPI(url, AbortSignal.any([signal, AbortSignal.timeout(3000)]))
  if (response.headers.get('x-gofurry-region') !== region || response.headers.get('x-gofurry-content-mode') !== 'SFW') {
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
