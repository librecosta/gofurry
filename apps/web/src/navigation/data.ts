import { externalURL, parseURL } from '../external-url'
import { defaultStringifySearch } from '@tanstack/react-router'
import { localizedPath } from '../locale-path'
import type { Locale } from '../locale-path'
import { categoryCodes, operatingFilters, operatingStatus, type OperatingFilter, type OperatingStatus } from './contracts'
import { normalizeSiteQuery } from '../main/search/query'
import { canonicalSiteLanguage, siteLanguageLimit } from './site-language'

export type CategoryCode = typeof categoryCodes[number]
export const tagCodes = ['forum', 'portfolio', 'fursuit', 'tutorial', 'wiki', 'directory', 'podcast', 'webcomic', 'roleplay', 'modding', 'convention'] as const
export const sorts = ['relevance', 'heat_7d', 'published_desc', 'name_asc'] as const
export const directoryPageSize = 32
export type Sort = typeof sorts[number]
export type Term = { code: string; zh: string; en: string }
export type Card = {
  public_id: string; slug: string; localizations: { locale: Locale; name: string; summary?: string }[]
  primary_category: CategoryCode | null; tags: string[]; first_published_at: string | null
  operating_status?: OperatingStatus
  logo_url?: string; cover_url?: string; visit_url?: string; rank?: number; heat_score?: number
}
type Heat = { status: 'ready' | 'cold' | 'stale' }
export type Home = {
  version: 2; featured: Card[]
  recent: Card[]; trending: Card[]; random: Card[]; categories: (Term & { count: number })[]; heat: Heat; interactions: boolean; tag_registry: Term[]
}
export type Directory = {
  version: 1; items: Card[]; total: number; next?: string; sort: Sort; effective_sort: Sort
  heat: Heat; tag_registry: Term[]; interactions: boolean
}

export type Criteria = { q: string; category: string[]; tags: string[]; tags_all: string[]; tags_exclude: string[]; rating?: string; languages: string[]; sort?: Sort; operating_status?: OperatingFilter }
export const emptyCriteria: Criteria = { q: '', category: [], tags: [], tags_all: [], tags_exclude: [], languages: [] }
export const normalizeKeyword = normalizeSiteQuery
const oneOf = (allowed: readonly string[]) => (value: string) => allowed.includes(value)

function codes(value: unknown, allow: (code: string) => boolean) {
  const list = Array.isArray(value) ? value : [value]
  return [...new Set(list.flatMap(code => typeof code === 'string' ? code.split(',') : []).filter(allow))].sort()
}

export function normalizeCriteria(raw: Record<string, unknown>): Criteria {
  const q = normalizeKeyword(typeof raw.q === 'string' ? raw.q : JSON.stringify(raw.q) ?? '')
  // Preserve invalid codes for the authoritative API to reject. Dropping them widens results.
  const tags = (value: unknown) => codes(value == null ? [] : Array.isArray(value) ? value.map(String) : String(value), Boolean)
  const sort = sorts.find(sort => raw.sort === sort)
  return {
    q, category: codes(raw.category, oneOf(categoryCodes)), tags: tags(raw.tags),
    tags_all: tags(raw.tags_all), tags_exclude: tags(raw.tags_exclude), rating: raw.rating == null ? undefined : String(raw.rating),
    languages: [...new Set(codes(raw.languages, code => canonicalSiteLanguage(code) !== undefined).map(code => canonicalSiteLanguage(code)!))].sort().slice(0, siteLanguageLimit),
    sort: sort === 'relevance' && !q ? undefined : sort,
    operating_status: operatingFilters.find(status => status !== 'available' && status === raw.operating_status),
  }
}

export const directorySort = (criteria: Criteria): Sort => criteria.sort ?? (criteria.q ? 'relevance' : 'heat_7d')

export function criteriaParams(c: Criteria) {
  return {
    q: c.q || undefined, category: c.category.slice().sort().join(',') || undefined,
    tags: c.tags.slice().sort().join(',') || undefined,
    tags_all: c.tags_all?.slice().sort().join(',') || undefined,
    tags_exclude: c.tags_exclude?.slice().sort().join(',') || undefined, rating: c.rating,
    languages: c.languages.slice().sort().join(',') || undefined,
    sort: c.sort,
    operating_status: c.operating_status === 'available' ? undefined : c.operating_status,
  }
}
export const criteriaQuery = (criteria: Criteria) => defaultStringifySearch(criteriaParams(criteria))
export const directoryPath = (locale: Locale) => localizedPath('/sites/directory', locale)
export const directoryHref = (locale: Locale, criteria = emptyCriteria) => directoryPath(locale) + criteriaQuery(criteria)

export function apiQuery(criteria: Criteria, locale: Locale, cursor?: string, pageSize?: number) {
  const params = new URLSearchParams({ locale })
  for (const [key, value] of Object.entries(criteriaParams(criteria))) if (value) params.set(key, value)
  if (cursor) params.set('cursor', cursor)
  if (pageSize !== undefined) params.set('page_size', String(pageSize))
  return params.toString()
}

export function safeBusinessURL(raw?: string) {
  const url = raw && raw.length <= 2048 && externalURL(raw)
  if (url && !url.hash) return url.href
}
export function safeImageURL(raw: string | undefined, role: 'logo' | 'cover') {
  if (!raw || raw.length > 2048) return
  const url = parseURL(raw)
  const suffix = role === 'logo' ? /\/sites\/logos\/[a-f0-9]{64}\.webp$/ : /\/sites\/covers\/[a-f0-9]{64}\.(?:webp|avif)$/
  if (url?.protocol === 'https:' && !url.username && !url.password && !url.search && !url.hash && suffix.test(url.pathname)) return url.href
}

function object(input: unknown): Record<string, unknown> {
  if (!input || typeof input !== 'object' || Array.isArray(input)) throw new Error('Invalid Sites response')
  return input as Record<string, unknown>
}
function assert(condition: unknown): asserts condition {
  if (!condition) throw new Error('Invalid Sites response')
}
function strings(value: unknown, max: number): value is string[] {
  return Array.isArray(value) && value.length <= max && value.every(value => typeof value === 'string')
}
function term(value: unknown): value is Term {
  const data = object(value)
  return ['code', 'zh', 'en'].every(key => typeof data[key] === 'string')
}
function siteIdentity(c: Record<string, unknown>) {
  assert(typeof c.public_id === 'string' && /^[0123456789abcdefghjkmnpqrstvwxyz]{16}$/.test(c.public_id) &&
    typeof c.slug === 'string' && /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(c.slug) && c.slug.length <= 80 &&
    (c.primary_category == null || typeof c.primary_category === 'string' && oneOf(categoryCodes)(c.primary_category)))
  return {
    public_id: c.public_id, slug: c.slug, primary_category: (c.primary_category ?? null) as CategoryCode | null,
    logo_url: safeImageURL(typeof c.logo_url === 'string' ? c.logo_url : undefined, 'logo'),
    operating_status: operatingStatus(c.operating_status),
  }
}

function card(value: unknown): Card {
  const c = object(value)
  assert(strings(c.tags, tagCodes.length) && c.tags.every(oneOf(tagCodes)) &&
    Array.isArray(c.localizations) && c.localizations.length >= 1 && c.localizations.length <= 2 &&
    (c.first_published_at === null || typeof c.first_published_at === 'string') &&
    c.localizations.every(value => {
      const l = object(value)
      return (l.locale === 'zh' || l.locale === 'en') && typeof l.name === 'string' && (l.summary === undefined || typeof l.summary === 'string')
    }))
  return {
    ...siteIdentity(c), localizations: c.localizations, tags: c.tags, first_published_at: c.first_published_at,
    visit_url: safeBusinessURL(typeof c.visit_url === 'string' ? c.visit_url : undefined),
    cover_url: safeImageURL(typeof c.cover_url === 'string' ? c.cover_url : undefined, 'cover'),
    rank: typeof c.rank === 'number' && Number.isInteger(c.rank) && c.rank >= 1 && c.rank <= 6 ? c.rank : undefined,
    heat_score: typeof c.heat_score === 'number' && Number.isSafeInteger(c.heat_score) && c.heat_score >= 0 ? c.heat_score : undefined,
  }
}

export function decodeSiteSearch(value: unknown, limit: number) {
  const { items } = object(value)
  assert(Array.isArray(items) && items.length <= limit)
  return items.map(value => {
    const item = object(value)
    const { locale, name } = item
    assert((locale === 'en' || locale === 'zh') && typeof name === 'string')
    return { ...siteIdentity(item), locale, name } as const
  })
}
export function decodeCards(value: unknown, max?: number) {
  assert(Array.isArray(value) && (max === undefined || value.length <= max))
  return value.map(card)
}
function heat(value: unknown): Heat {
  const status = object(value).status
  assert(status === 'ready' || status === 'cold' || status === 'stale')
  return { status }
}
export function decodeHome(value: unknown): Home {
  const data = object(value)
  assert(data.version === 2 && Array.isArray(data.categories) && data.categories.length === 8)
  const categories = data.categories.map(item => {
    const c = object(item)
    const count = c.count
    assert(term(c) && typeof count === 'number' && Number.isSafeInteger(count) && count >= 0)
    return { code: c.code, zh: c.zh, en: c.en, count }
  })
  assert(categoryCodes.every(code => categories.some(item => item.code === code)))
  const tags = data.tag_registry ?? []
  assert(Array.isArray(tags) && tags.length <= tagCodes.length && tags.every(term))
  return {
    version: 2, featured: decodeCards(data.featured, 6),
    recent: decodeCards(data.recent, 8), trending: decodeCards(data.trending, 6), random: decodeCards(data.random, 6), categories,
    heat: heat(data.heat), interactions: data.interactions === true, tag_registry: tags,
  }
}
export function decodeDirectory(value: unknown, pageSize = 24): Directory {
  const d = object(value)
  // Preserve invalid codes for the authoritative API to reject. Dropping them widens results.
  const tags = (value: unknown) => codes(value == null ? [] : Array.isArray(value) ? value.map(String) : String(value), Boolean)
  const sort = sorts.find(sort => sort === d.sort), effective = sorts.find(sort => sort === d.effective_sort)
  assert(d.version === 1 && typeof d.total === 'number' && Number.isSafeInteger(d.total) && d.total >= 0 &&
    (d.next === undefined || typeof d.next === 'string' && /^[A-Za-z0-9_-]{1,200}$/.test(d.next)) &&
    Array.isArray(d.tag_registry) && d.tag_registry.length <= tagCodes.length && d.tag_registry.every(term) &&
    sort && effective)
  return {
    version: 1, items: decodeCards(d.items, pageSize), total: d.total, next: d.next, sort, effective_sort: effective,
    heat: heat(d.heat), tag_registry: d.tag_registry, interactions: d.interactions === true,
  }
}

export function decodeRelated(value: unknown) {
  return decodeCards(object(value).items, 6)
}

export function decodeRandomSites(value: unknown) {
  return decodeCards(object(value).items, 6)
}
