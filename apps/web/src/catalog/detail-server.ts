import { webConfig } from '../web-config.server'
import { readCatalogAPI } from './read-api.server'
import { createServerFn, createServerOnlyFn } from '@tanstack/react-start'
import { getRequest, setResponseStatus } from '@tanstack/react-start/server'
import type { Region } from '../locale-path'
import { decodeRelated } from '../navigation/data'
import { publicOrigin } from './public-origin.server'
import { decodeSiteProfile, decodeSiteStats, type SiteProfileData } from './site-profile-data'

export type Kind = 'sites' | 'games'
export type Localized = { locale: 'zh' | 'en'; name: string; summary?: string; body?: string; operating_note?: string }
type Identity = { public_id: string; slug: string; localizations: Localized[] }
export type Detail =
  | (Identity & { kind: 'sites' } & SiteProfileData)
  | (Identity & { kind: 'games'; sources: { platform_code: string; external_key: string; source_url?: string }[] })
type Lookup = { kind: Kind; publicId: string; region: Region }
type Result = { state: 'missing' } | { state: 'unavailable' } | { state: 'published'; detail: Detail; origin: string }

const publicID = /^[0123456789abcdefghjkmnpqrstvwxyz]{16}$/
const slug = /^[a-z0-9]+(?:-[a-z0-9]+)*$/

export function isPublicID(value: string) { return value.length === 16 && publicID.test(value) }

function webAddress(value: unknown): value is string {
  if (typeof value !== 'string' || value.length > 2048) return false
  const parsed = URL.parse(value)
  return Boolean(parsed && (parsed.protocol === 'https:' || parsed.protocol === 'http:') && !parsed.username && !parsed.password && !parsed.hash)
}

function decode(input: unknown, kind: Kind, id: string): Detail {
  if (!input || typeof input !== 'object') throw new Error('Invalid API payload')
  const item = input as Record<string, unknown>
  if (item.public_id !== id || typeof item.slug !== 'string' || item.slug.length > 80 || slug.exec(item.slug)?.[0] !== item.slug ||
    !Array.isArray(item.localizations) || kind === 'sites' && item.localizations.length === 0 || item.localizations.length > 2) throw new Error('Invalid API identity')
  const localizations: Localized[] = item.localizations.map(value => {
    if (!value || (value.locale !== 'zh' && value.locale !== 'en') || typeof value.name !== 'string' || !value.name.trim() ||
      (value.summary !== undefined && typeof value.summary !== 'string')) throw new Error('Invalid API localization')
    return { locale: value.locale, name: value.name, summary: value.summary,
      ...(kind === 'sites' && typeof value.operating_note === 'string' ? { operating_note: value.operating_note } : {}),
      ...(kind === 'sites' && item.reviewed === true && typeof value.body === 'string' && value.body.length <= 10240 ? { body: value.body } : {}) }
  })
  if (new Set(localizations.map(value => value.locale)).size !== localizations.length) throw new Error('Duplicate API localization')
  const identity = { public_id: id, slug: item.slug, localizations }
  if (kind === 'sites') {
    const profile = decodeSiteProfile(item)
    if (!profile.reviewed) for (const entry of localizations) delete entry.body
    return { ...identity, kind, ...profile }
  }
  if (!Array.isArray(item.sources) || item.sources.length > 16) throw new Error('Invalid API sources')
  return { ...identity, kind, sources: item.sources.map(value => {
    if (!value || typeof value.platform_code !== 'string' || typeof value.external_key !== 'string' ||
      (value.source_url !== undefined && !webAddress(value.source_url))) throw new Error('Invalid API source')
    return { platform_code: value.platform_code, external_key: value.external_key, source_url: value.source_url }
  }) }
}

export const readCatalogDetail = createServerFn({ method: 'GET' }).validator((input: Lookup) => {
  if (!input || !['sites', 'games'].includes(input.kind) || typeof input.publicId !== 'string' || !isPublicID(input.publicId) ||
    (input.region !== 'CN' && input.region !== 'INTL')) throw new Error('Invalid catalog request')
  return input
}).handler(async ({ data }): Promise<Result> => {
  const result = await lookupCatalogDetail(data, getRequest().signal)
  if (result.state === 'unavailable') setResponseStatus(503)
  return result
})

export const lookupCatalogDetail = createServerOnlyFn(async ({ kind, publicId, region }: Lookup, signal: AbortSignal): Promise<Result> => {
  try {
    const deployment = webConfig().region
    if (deployment !== region) throw new Error('Region mismatch')
    const url = new URL(`/api/v1/${kind}/${publicId}`, webConfig().api_origin)
    if (kind === 'sites') url.searchParams.set('profile', '1')
    const response = await readCatalogAPI(url, AbortSignal.any([signal, AbortSignal.timeout(3000)]))
    if (response.headers.get('x-gofurry-region') !== deployment || response.headers.get('x-gofurry-content-mode') !== 'SFW') {
      await response.body?.cancel()
      throw new Error('API deployment mismatch')
    }
    if (response.status !== 200) {
      await response.body?.cancel()
      if (response.status === 404) return { state: 'missing' }
      throw new Error('Catalog API unavailable')
    }
    const payload = await response.json()
    const detail = decode(payload, kind, publicId)
    if (detail.kind === 'sites') {
      detail.interactions = detail.reviewed && response.headers.get('x-gofurry-interactions') === 'enabled'
      detail.yearbooks = publishedYears(payload.yearbooks)
      if (detail.reviewed) {
        detail.related = decodeRelated({ items: payload.related ?? [] })
        detail.stats = decodeSiteStats(payload.stats)
      }
    }
    return { state: 'published', detail, origin: publicOrigin() }
  } catch {
    return { state: 'unavailable' }
  }
})

function publishedYears(years: unknown) {
  if (!Array.isArray(years) || years.length > 64) return []
  return years.filter((year): year is number => typeof year === 'number' && Number.isInteger(year) && year >= 2000 && year <= 9998)
}
