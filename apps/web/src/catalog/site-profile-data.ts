import { externalURL } from '../external-url'
import { validYear } from '../yearbook/path'
import type { Card, CategoryCode, Term } from '../navigation/data'
import { categoryCodes, operatingStatus, type OperatingStatus } from '../navigation/contracts'
import { safeBusinessURL, safeImageURL, tagCodes } from '../navigation/data'
import { canonicalSiteLanguage, siteLanguageLimit } from '../navigation/site-language'

const contentConditions = ['unknown', 'public', 'account', 'restricted'] as const
const registrationConditions = ['unknown', 'open', 'invite', 'closed', 'not_applicable'] as const
export type AccessConditions = { content: typeof contentConditions[number]; registration: typeof registrationConditions[number] }
export type OfficialLink = { kind: string; url: string; en?: string; zh?: string }

type Observation = {
  source: string; ruleset: string
  last_observed_at: string; observation_state: 'last_observed' | 'recent_observation'; first_observed_at?: string
}
const technologyCategories = ['cms', 'community', 'framework', 'edge_hosting', 'server'] as const
export type TechnologyCategory = typeof technologyCategories[number]
export type Technology = Observation & (
  { kind: 'http'; http_status: number } |
  { kind: 'tls'; connection_tls_version?: 'TLS 1.2' | 'TLS 1.3' } |
  { kind: 'fingerprint'; technology: string; category?: TechnologyCategory; confidence: 'high' | 'medium' }
)
export type SiteStats = {
  heat_score?: number; detail_views?: number; outbound_clicks?: number
  total_detail_views?: number; total_outbound_clicks?: number
  window_start: string; window_end: string
}
export type YearbookEdition = { year: number; edition: 'published' } | { year: number; edition: 'current'; updated_at: string }
export type SiteProfileData = {
  operatingStatus: OperatingStatus
  operatingEffectiveOn?: string
  visitAllowed: boolean
  addresses: { kind: 'primary' | 'alternate'; url: string }[]
  primaryCategory?: CategoryCode
  secondaryCategories: CategoryCode[]
  tags: Term[]
  firstPublishedAt?: string
  logo?: string
  cover?: string
  technology: Technology[]
  yearbooks: YearbookEdition[]
  related: Card[]
  contentRating?: string
  restricted?: boolean
  interactions: boolean
  stats?: SiteStats
  supportedLanguages: string[]
  access?: AccessConditions
  officialLinks: OfficialLink[]
}

function category(value: unknown): value is CategoryCode {
  return categoryCodes.some(code => code === value)
}

function validDate(value: unknown): value is string {
  return typeof value === 'string' && value.length <= 35 && Number.isFinite(Date.parse(value))
}

function decodeTechnology(value: unknown): Technology[] {
  // At most one HTTP and TLS observation and 18 whitelisted fingerprints.
  if (!Array.isArray(value) || value.length > 20) return []
  return value.flatMap<Technology>(item => {
    if (!item || typeof item.source !== 'string' || !/^[a-z0-9.-]{1,253}$/.test(item.source) ||
      !validDate(item.last_observed_at) || !['last_observed', 'recent_observation'].includes(item.observation_state) ||
      !['web-passive-1', 'gofurry-evidence-1'].includes(item.ruleset)) return []
    const base = { source: item.source, ruleset: item.ruleset, last_observed_at: item.last_observed_at,
      observation_state: item.observation_state,
      first_observed_at: validDate(item.first_observed_at) ? item.first_observed_at : undefined }
    if (item.kind === 'http' && Number.isInteger(item.http_status) && item.http_status >= 100 && item.http_status <= 599) {
      return [{ ...base, kind: 'http', http_status: item.http_status } as const]
    }
    if (item.kind === 'tls') {
      const version = item.connection_tls_version
      return [{ ...base, kind: 'tls', connection_tls_version: version === 'TLS 1.2' || version === 'TLS 1.3' ? version : undefined }]
    }
    if (item.kind === 'fingerprint' && typeof item.technology === 'string' && /^[a-z0-9-]{1,30}$/.test(item.technology) &&
      (item.confidence === 'high' || item.confidence === 'medium')) {
      return [{ ...base, kind: 'fingerprint', technology: item.technology, confidence: item.confidence,
        category: technologyCategories.find(code => code === item.category) }]
    }
    return []
  })
}

export function decodeSiteProfile(item: Record<string, unknown>): SiteProfileData {
  const primaryCategory = category(item.primary_category) ? item.primary_category : undefined
  if (!Array.isArray(item.addresses) || item.addresses.length > 16) throw new Error('Invalid Site addresses')
  const addresses = item.addresses.flatMap<SiteProfileData['addresses'][number]>(value => {
    const url = safeBusinessURL(typeof value?.url === 'string' ? value.url : undefined)
    return url && (value.kind === 'primary' || value.kind === 'alternate') ? [{ kind: value.kind, url }] : []
  })
  const tags = Array.isArray(item.tags) && item.tags.length <= tagCodes.length ? item.tags.filter(tag =>
    tag && tagCodes.some(code => code === tag.code) && typeof tag.zh === 'string' && typeof tag.en === 'string') : []
  const supportedLanguages = Array.isArray(item.supported_languages) ? item.supported_languages.slice(0, siteLanguageLimit)
    .filter((code): code is string => typeof code === 'string' && canonicalSiteLanguage(code) !== undefined) : []
  const access = item.access && typeof item.access === 'object' ? item.access as Partial<AccessConditions> : undefined
  const officialLinks = Array.isArray(item.official_links) ? item.official_links.slice(0, 24).flatMap<OfficialLink>(link => {
    const url = typeof link?.url === 'string' && link.url.length <= 2048 && externalURL(link.url)?.href
    return url && typeof link.kind === 'string' ? [{ kind: link.kind, url,
      en: typeof link.en === 'string' ? link.en : undefined, zh: typeof link.zh === 'string' ? link.zh : undefined }] : []
  }) : []
  return {
    contentRating: typeof item.content_rating === 'string' ? item.content_rating : undefined,
    restricted: item.restricted === true,
    addresses, primaryCategory, tags, supportedLanguages, officialLinks,
    access: access ? { content: contentConditions.find(code => code === access.content) ?? 'unknown',
      registration: registrationConditions.find(code => code === access.registration) ?? 'unknown' } : undefined,
    operatingStatus: operatingStatus(item.operating_status),
    operatingEffectiveOn: validDate(item.operating_effective_on) ? item.operating_effective_on : undefined,
    visitAllowed: item.visit_allowed === true,
    secondaryCategories: Array.isArray(item.secondary_categories) ? item.secondary_categories.filter(category).slice(0, 2) : [],
    firstPublishedAt: validDate(item.first_published_at) ? item.first_published_at : undefined,
    cover: safeImageURL(typeof item.cover_url === 'string' ? item.cover_url : undefined, 'cover'),
    logo: safeImageURL(typeof item.logo_url === 'string' ? item.logo_url : undefined, 'logo'),
    technology: decodeTechnology(item.technology), yearbooks: decodeYearbookEditions(item.yearbooks), related: [], interactions: false,
  }
}

export function decodeSiteStats(value: unknown): SiteStats | undefined {
  if (!value || typeof value !== 'object') return
  const item = value as Record<string, unknown>
  if (!validDate(item.window_start) || !validDate(item.window_end) ||
    !/^\d{4}-\d{2}-\d{2}$/.test(item.window_start) || !/^\d{4}-\d{2}-\d{2}$/.test(item.window_end) || item.window_start > item.window_end) return
  const count = (value: unknown) => typeof value === 'number' && Number.isSafeInteger(value) && value >= 0 ? value : undefined
  const views = count(item.detail_views), clicks = count(item.outbound_clicks), heat = count(item.heat_score)
  const totalViews = count(item.total_detail_views), totalClicks = count(item.total_outbound_clicks)
  if ([views, clicks, heat, totalViews, totalClicks].every(metric => metric === undefined)) return
  return { window_start: item.window_start, window_end: item.window_end, detail_views: views, outbound_clicks: clicks,
    heat_score: heat, total_detail_views: totalViews, total_outbound_clicks: totalClicks }
}

function decodeYearbookEditions(items: unknown): YearbookEdition[] {
  if (!Array.isArray(items) || items.length > 64) return []
  return items.flatMap<YearbookEdition>(item => {
    if (!item || !validYear(item.year)) return []
    if (item.edition === 'published') return [{ year: item.year, edition: 'published' }]
    if (item.edition === 'current' && validDate(item.updated_at)) {
      return [{ year: item.year, edition: 'current', updated_at: item.updated_at }]
    }
    return []
  })
}
