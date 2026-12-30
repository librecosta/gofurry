import { externalURL } from '../external-url'
import type { Locale } from '../locale-path'
import { mediaURL, type Copy, type DistributionChannel, type Game, type List, type TaxonomyLabel, type systems } from './data'

import { countries, type Country, type Currency } from './markets'
import type { artworkFamilies } from './published-media'

export type PublicGameMediaImage = {
  asset_type: keyof typeof artworkFamilies; asset_family: 'store' | 'library' | 'community'; url: string
}
export type SteamMovieSources = Partial<Record<'mp4_max' | 'mp4_480' | 'webm_max' | 'webm_480' | 'hls_h264' | 'dash_h264' | 'dash_av1', string>>
export type PublicGameMovie = { movie_id: string; name: string; thumbnail_url?: string; watch_url?: string; highlight?: boolean; sources: SteamMovieSources }
export type PublicGalleryItem = { position: number; role?: PublicGameMediaImage['asset_type'] | 'screenshot'; thumbnail_url?: string; full_url?: string; movie?: PublicGameMovie }
export type PublicGameGallery = { locale: Locale | 'und'; fallback: boolean; cover?: PublicGalleryItem; portrait?: PublicGalleryItem;
  background?: PublicGalleryItem; items: PublicGalleryItem[]; next?: string }

type Evidence = { locale: string; store_country: Country; observed_at: string; status: 'observed' | 'historical' }
type Label = { id: string; name: string }
export type StoreDetails = Evidence & {
  description?: string; type?: string; supported_languages?: string; developers?: string[]; publishers?: string[]
  platforms?: { windows?: boolean; mac?: boolean; linux?: boolean }; categories?: Label[]; genres?: Label[]
  genre_codes?: string[]
}
type PriceState = 'free' | 'zero_price' | 'priced'
export type Quote = { locale: string; store_country: Country; currency: Currency; state: PriceState; observed_at: string; confirmed_at: string
  amounts: null | { currency: Currency; initial: number; final: number; discount_percent: number } }
export type GameSource = DistributionChannel & { active: boolean; preferred: boolean; interaction_key?: string
  price_minimums?: Partial<Record<Country, { amount: number; from: string; through: string }>>
  details?: StoreDetails; quotes: Quote[]; players?: { count: number; observed_at: string } }
export type Story = { app_id: string; gid: string; title: string; url: string; published_at: string
  article_id?: string; locale?: 'en' | 'zh'; summary?: string; cover?: string }
export type NewsArticle = { id: string; app_id: string; title: string; locale: 'en' | 'zh'; published_at: string
  updated_at?: string; url: string; html: string; summary: string; tags?: string[]
  metrics?: { comment_count?: number; vote_up_count?: number; vote_down_count?: number } }
export const newsArticleID = (value: unknown): value is string => typeof value === 'string' &&
  /^[0-9a-f]{8}-[0-9a-f]{4}-7[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/.test(value)
export type Related = { public_id: string; slug: string; localizations: Copy[]; cover?: PublicGalleryItem;
  genres?: string[]; editorial_tags?: { code: string; name: string }[] }
import type { PublicGameRichDetails } from './profile-rich-details'

export type CanonicalRelease = { state: string; precision: string; exact_date?: string; year?: number; month?: number; quarter?: number; window_start?: string; window_end?: string }
export type PriceValue = { state: PriceState; currency: string; final?: number; original?: number; discount?: number }
type ChangeValue = boolean | CanonicalRelease | PriceValue | null
export type PublicSteamChange = { day: string; code: string; market: Country; before: ChangeValue; after: ChangeValue; quality: 'observed' }
export type SteamFacts = {
  official_release?: CanonicalRelease
  release_observed_at?: string; first_available?: { window_start: string; window_end: string }
  languages?: { code?: string; steam_name: string; interface?: boolean; subtitles?: boolean; full_audio?: boolean; sort_order: number }[]
  free?: boolean; platforms: { windows?: boolean; mac?: boolean; linux?: boolean }
  quality: Record<string, { quality: 'observed' | 'not_observed' | 'stale' | 'unavailable'; observed_at?: string }>
  prices: { market: Country; state: PriceState; currency: string; final?: number; discount?: number; observed_at: string; quality: string }[]
  players: { days: number; samples: number; missing_days: number; observed_at?: string; quality: string }
  changes: PublicSteamChange[]
}
export type GameRequirements = {
  platform: 'steam'; app_id: number; locale: string; market: Country; egress_region: string; observed_at: string; version: string
  windows?: Requirements; macos?: Requirements; linux?: Requirements
}
type Requirements = { minimum?: string; recommended?: string }
export type Profile = Related & {
  content_rating?: 'sfw' | 'nsfw'
  restricted?: boolean
  first_published_at?: string
  interactions?: boolean
  statistics?: { detail_views: number; outbound_clicks: number; total_detail_views: number; total_outbound_clicks: number
    heat_score?: number; window_start: string; window_end: string }

  taxonomy?: TaxonomyLabel[]
  runtime_platforms?: typeof systems[number][]; supported_languages?: string[]
  official_links?: import('../catalog/site-profile-data').OfficialLink[]; development_ended?: boolean; service_ended?: boolean
  free_distribution?: boolean; release_state?: Game['release_state']; release?: Game['release']; system_requirements?: GameRequirements[]
  steam_facts?: SteamFacts; steam_facts_app_id?: string; published_details?: PublicGameRichDetails; gallery_presentation?: PublicGameGallery; sources: GameSource[]; related: Related[]; news: List<Story>; news_status: 'available' | 'unavailable' }

export const profileTabs = ['overview', 'media', 'information', 'insights', 'news', 'reviews'] as const
export type ProfileTab = typeof profileTabs[number]
export const profileTab = (value: unknown) => profileTabs.find(tab => tab === value) ?? 'overview'
export type PlayerDay = { day: string; samples: number; maximum: number; average: number; observed_at: string }
export type InsightPrice = { state: PriceState; final: number | null; original: number | null; discount_percent: number | null }
export type PriceDay = InsightPrice & { day: string; observed_at: string; observation_id: string; previous?: InsightPrice }
export type PlayerOverview = { latest: { count: number; observed_at: string }; peak: number; average: number; days: number }
export type Insights = {
  app_id?: string; store_country: Country; currency: Currency; price_locale?: string
  range: number; ranges: number[]; from_day: string; through_day: string
  players?: PlayerOverview; changes?: PublicSteamChange[]
  player_days: PlayerDay[]; price_days: PriceDay[]; price_changes: PriceDay[]; news: Story[]
}

export const validApp = (id: string) => /^[1-9][0-9]{0,9}$/.test(id) && Number(id) <= 4294967295

export function profileMediaURL(raw: string | undefined, video = false) {
  const safe = mediaURL(raw)
  if (!safe) return undefined
  return (video ? /\.(mp4|webm)$/i : /\.(jpe?g|png|webp|avif)$/i).test(new URL(safe).pathname) ? safe : undefined
}

export function marketOffer(source: GameSource, market: Country) {
  if (!source.active || source.delisted || source.details?.type === 'demo') return { free: false }
  const quote = source.quotes.find(item => item.store_country === market && item.currency === countries[market])
  return { quote, minimum: source.price_minimums?.[market], free: quote?.state === 'free' || Boolean(source.free_distribution) }
}

export function sourceURL(source: GameSource) {
  const raw = source.source_url
  if (!source.active || source.delisted) return undefined
  if (source.platform_code === 'steam' && validApp(source.external_key) &&
      raw === 'https://store.steampowered.com/app/' + source.external_key + '/') return raw
  if (source.platform_code === 'steam' || !raw || raw.length > 2048) return undefined
  const url = externalURL(raw)
  return url && !url.hash ? raw : undefined
}

export function storyURL(story: Pick<Story, 'app_id' | 'url'>) {
  if (typeof story.url !== 'string' || !validApp(story.app_id) || story.url.length > 220) return undefined
  const eventQuery = /^https:\/\/store\.steampowered\.com\/news\/\?(?:emclan=([0-9]+)&emgid=([0-9]+)|emgid=([0-9]+)&emclan=([0-9]+))$/.exec(story.url)
  if (eventQuery?.[0] === story.url && validStoryID(eventQuery[1] ?? eventQuery[4]) && validStoryID(eventQuery[2] ?? eventQuery[3])) {
    return story.url
  }
  const root = 'https://steamcommunity.com/'
  for (const path of [root + 'announcements/detail/', root + 'games/' + story.app_id + '/announcements/detail/',
    root + 'ogg/' + story.app_id + '/announcements/detail/', 'https://store.steampowered.com/news/app/' + story.app_id + '/view/']) {
    if (story.url.startsWith(path) && validStoryID(story.url.slice(path.length))) return story.url
  }
  return undefined
}

function validStoryID(id: string) {
  if (!/^[1-9][0-9]{0,19}$/.test(id)) return false
  const n = BigInt(id)
  return n <= 18446744073709551615n && n.toString() === id
}

export function utcDate(raw: string, locale: Locale, clock = false) {
  const parsed = new Date(raw.length === 10 ? raw + 'T00:00:00Z' : raw)
  return Number.isFinite(parsed.valueOf()) ? new Intl.DateTimeFormat(locale === 'zh' ? 'zh-CN' : 'en', {
    dateStyle: 'medium', ...(clock ? { timeStyle: 'short' } : {}), timeZone: 'UTC',
  }).format(parsed) + (clock ? ' UTC' : '') : raw
}

export function money(amount: number, currency: string, locale: Locale, currencyDisplay: 'code' | 'symbol' = 'code') {
  // Steam encodes hundredths even for yen. Intl determines display precision.
  const formatted = new Intl.NumberFormat(locale === 'zh' ? 'zh-CN' : 'en', {
    style: 'currency', currency, currencyDisplay, minimumFractionDigits: currency === 'TWD' ? 0 : undefined,
  }).format(amount / 100)
  if (currencyDisplay === 'symbol' && currency === 'JPY') return formatted.replace(/^¥/, 'JP¥')
  return formatted
}
