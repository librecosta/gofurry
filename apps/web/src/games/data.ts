import { businessQuery } from '../catalog/campaign'
import { localizedPath } from '../locale-path'
import type { Locale } from '../locale-path'
import type { TimelinePrecision } from '../main/ui/timeline-date'
import { countries, isMarket, type Country, type Currency } from './markets'

export const stores = ['steam', 'itch_io', 'epic', 'gog', 'google_play', 'app_store', 'roblox', 'website', 'other'] as const
export const systems = ['windows', 'macos', 'linux', 'android', 'ios', 'web', 'nintendo_switch', 'playstation', 'xbox'] as const
export const phases = ['upcoming', 'released', 'unknown'] as const
export const datedTimelinePhases = ['released', 'upcoming_overdue', 'upcoming'] as const
export const undatedTimelinePhases = ['released_unknown', 'upcoming_tba', 'unknown'] as const
export const timelinePhases = ['released', 'released_unknown', 'upcoming_overdue', 'upcoming', 'upcoming_tba', 'unknown'] as const
export const prices = ['free', 'discount'] as const
export const sorts = ['added_desc', 'heat_7d', 'release_desc', 'upcoming_asc', 'updated_desc', 'price_asc', 'price_desc', 'discount_desc', 'name_asc'] as const
export const collectionSorts = ['published_desc', 'members_desc', 'members_asc', 'name_asc', 'name_desc'] as const
export const dateFilters = ['released_from', 'released_to', 'playable_from', 'playable_to', 'planned_from', 'planned_to'] as const

export type Copy = { locale: Locale; name: string; summary?: string }
export type Summary = { public_id: string; slug: string; localizations: Copy[]; first_published_at: string | null }
export type EditorialLabel = { code: string; name: string }
export type TaxonomyLabel = EditorialLabel & { domain: string; role: 'primary' | 'secondary' | 'tag' }
export type GameCardSummary = Summary & {
  cover?: { thumbnail_url?: string; full_url?: string }
  editorial_tags: EditorialLabel[]
}
export type DistributionChannel = { platform_code: string; external_key: string; source_url?: string; channel_name?: string; delisted?: boolean; free_distribution?: boolean }
export type GameTimeline =
  | { phase: typeof datedTimelinePhases[number]; chronology: { source: 'release' | 'early_access' | 'planned_release';
      precision: TimelinePrecision; window_start: string; window_end: string; inferred?: boolean } }
  | { phase: typeof undatedTimelinePhases[number]; chronology?: never }
export type GameCardData = GameCardSummary & {
  platforms: DistributionChannel[]
  free_distribution?: boolean
  genres: string[]
  systems: typeof systems[number][]
  price_summary?: { platform: 'steam'; app_id: string; store_country: Country; state: string; confirmed_at: string;
    amounts: { currency: Currency; initial: number; final: number; discount_percent: number } | null }
}
export type Game = GameCardData & {
  heat_score?: number
  last_update?: string
  portrait?: GameCardSummary['cover']; background?: GameCardSummary['cover']
  release_state: typeof phases[number]
  timeline?: GameTimeline
  release?: { platform: 'steam'; app_id: string; text: string; precision: string; day: string | null; locale: 'en' | 'zh-cn'; early_access?: boolean;
    first_observed_available_on?: string; window_start?: string; window_end?: string }
}
export type List<T> = { items: T[]; after?: string }
export type CollectionPreviewGame = Pick<Game, 'public_id' | 'cover' | 'portrait'>
export type CollectionSummary = Summary & { member_count: number; preview_games: CollectionPreviewGame[] }
export type CollectionList = List<CollectionSummary> & { total: number }
export type TaxonomyGroup = EditorialLabel & { terms: EditorialLabel[] }
export type Directory = List<Game> & { total: number; genre_options: EditorialLabel[]; taxonomy: TaxonomyGroup[] }
export const directoryPageSize = 48
export type Home = {
  recent: Game[]; upcoming: Game[]; released: Game[]; offers: Game[]; free: Game[]; trending: Game[]
  genres: EditorialLabel[]
  collections: Summary[]
  news: (Pick<Summary, "public_id" | "slug" | "localizations"> & { gid: string; app_id: string; title: string; url: string; published_at: string;
    article_id?: string; author?: string; cover_url?: string; game_cover?: Game["cover"] })[]
}
export type Collection = Summary & { member_count: number; members: List<Game>; as_of_date?: string }
export type Kind = 'home' | 'directory' | 'collections' | 'members'
export type Criteria = { q?: string; genre?: string; tag?: string; store?: string; system?: string; phase?: string; price?: string; market?: string; min_price?: string; max_price?: string; language?: string; tags?: string; tags_all?: string; tags_exclude?: string; rating?: string;
  released_from?: string; released_to?: string; playable_from?: string; playable_to?: string; planned_from?: string; planned_to?: string; sort?: string; after?: string; view?: string }
export const publicSlug = /^[a-z0-9]+(?:-[a-z0-9]+)*$/
export const editorialCode = (value: string) => value.length <= 64 && publicSlug.test(value)

export function gamePath(kind: Kind, locale: Locale, entity?: Pick<Summary, 'public_id' | 'slug'>) {
  const suffix = kind === 'home' ? '' : kind === 'members' && entity
    ? '/collections/' + entity.public_id + '/' + entity.slug : '/' + kind
  return localizedPath('/games' + suffix, locale)
}

export function criteriaQuery(c: Criteria) {
  const query = new URLSearchParams()
  for (const key of ['q', 'genre', 'tag', 'store', 'system', 'phase', 'price', 'market', 'min_price', 'max_price', 'language', 'tags', 'tags_all', 'tags_exclude', 'rating', ...dateFilters, 'sort', 'view', 'after'] as const) {
    const value = c[key]
    if (value && !(key === 'sort' && (value === 'added_desc' || value === 'published_desc'))) query.set(key, value)
  }
  const search = query.toString()
  return search ? '?' + search : ''
}

export function parseCriteria(raw: string, kind: Kind): Criteria | null {
  if (raw.length > 6000 || /%(?![0-9A-Fa-f]{2})/.test(raw)) return null
  const out: Criteria = {}
  const allowed = kind === 'directory' ? ['q','genre','tag','store','system','phase','price','market','min_price','max_price','language','tags','tags_all','tags_exclude','rating',...dateFilters,'sort','after']
    : kind === 'collections' ? ['q','sort','after'] : kind === 'members' ? ['view','phase','after'] : []
  const seen = new Set<string>()
  for (const [key, value] of new URLSearchParams(businessQuery(raw))) {
    if (kind === 'directory' && key === 'market' && !isMarket(value)) continue
    if (!allowed.includes(key) || seen.has(key) || /[\p{Cc}\uFFFD]/u.test(value)) return null
    seen.add(key)
    if (key === 'q') {
      if ([...value].length > 100) return null
      out.q = value.trim()
    } else if (key === 'genre' || key === 'tags' || key === 'tags_all' || key === 'tags_exclude') {
      const values = [...new Set(value.split(','))]
      if (values.length > (key === 'genre' ? 23 : 92) || values.some(item => !editorialCode(item))) return null
      out[key] = values.sort().join(',')
    } else if (key === 'rating') {
      if (value !== 'sfw' && value !== 'nsfw') return null
      out.rating = value
    } else if (key === 'tag') {
      if (!editorialCode(value)) return null
      out.tag = value
    } else if (key === 'language') {
      const values = value.split(',')
      if (values.some(code => !/^[a-z\d]+(?:-[a-z\d]+)*$/i.test(code))) return null
      out.language = values.join(',')
    } else if (dateFilters.some(date => date === key)) {
      if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return null
      out[key as typeof dateFilters[number]] = value
    } else if (key === 'store' || key === 'system') {
      const values = value.split(',').map(code => key === 'system' && code === 'mac' ? 'macos' : code)
      const options: readonly string[] = key === 'store' ? stores : systems
      if (values.some(code => !options.includes(code))) return null
      out[key] = [...new Set(values)].sort().join(',')
    } else if (key === 'min_price' || key === 'max_price') {
      if (!/^\d{1,10}$/.test(value) || Number(value) > 1_000_000_000) return null
      out[key] = value
    } else if (key === 'after') {
      if (!/^[A-Za-z0-9_-]{1,2048}$/.test(value)) return null
      out.after = value
    } else {
      const choices = { store: stores, system: systems, phase: kind === 'members' ? timelinePhases : phases, price: prices, market: Object.keys(countries),
        sort: kind === 'collections' ? collectionSorts : sorts, view: ['editorial', 'timeline'] } as const
      if (!Object.prototype.hasOwnProperty.call(choices, key)) return null
      const name = key as keyof typeof choices
      const canonical = name === 'system' && value === 'mac' ? 'macos' : value
      if (canonical && !choices[name].some(code => code === canonical)) return null
      if (canonical) out[name] = canonical
    }
  }
  if (kind === 'members' && out.view === 'editorial' && out.phase) return null
  const any = new Set([out.genre, out.tag, out.tags].flatMap(v => v?.split(',') ?? []))
  const terms = [...any, ...(out.tags_all?.split(',') ?? []), ...(out.tags_exclude?.split(',') ?? [])]
  if (terms.length > 92 || new Set(terms).size !== terms.length) return null
  return out
}

export function displayCopy(row: Pick<Summary, "localizations">, locale: Locale) {
  return row.localizations.find(item => item.locale === locale) ?? row.localizations[0]
}

export function mediaURL(raw?: string) {
  if (!raw || raw.length > 512 || /[\\<>\s\u0000-\u001f]/.test(raw)) return undefined
  try {
    const parsed = new URL(raw)
    const host = parsed.hostname
    if (parsed.protocol !== 'https:' || parsed.host !== host || parsed.username || parsed.password || parsed.search || parsed.hash ||
        parsed.pathname === '/' || /[\\<>\u0000-\u001f]/.test(decodeURIComponent(parsed.pathname))) return undefined
    if (host.endsWith('.steamstatic.com') || host.endsWith('.steamcontent.com') ||
        host === 'steamcdn-a.akamaihd.net' || host === 'steamuserimages-a.akamaihd.net' ||
        /\/games\/images\/[a-f0-9]{64}\.webp$/.test(parsed.pathname)) return parsed.href
  } catch { return undefined }
  return undefined
}
