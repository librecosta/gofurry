import { readBudget } from './read-budgets'
import { webConfig } from '../web-config.server'
import { readCatalogAPI } from './read-api.server'
import { createServerFn, createServerOnlyFn } from '@tanstack/react-start'
import { getRequest, setResponseStatus } from '@tanstack/react-start/server'
import { decodeRelated } from '../navigation/data'
import { isPublicID } from './public-path'
import { pageContext, type PageContext } from './public-origin.server'
import { decodeSiteProfile, decodeSiteStats, type SiteProfileData } from './site-profile-data'

export type Localized = { locale: 'zh' | 'en'; name: string; summary?: string; body?: string }
type Identity = { public_id: string; slug: string; localizations: Localized[] }
export type SiteDetail = Identity & SiteProfileData
type Lookup = { publicId: string }
type Result = { state: 'missing' } | { state: 'unavailable' } | ({ state: 'published'; detail: SiteDetail } & PageContext)

const slug = /^[a-z0-9]+(?:-[a-z0-9]+)*$/

function decode(input: unknown, id: string): SiteDetail {
  if (!input || typeof input !== 'object') throw new Error('Invalid API payload')
  const item = input as Record<string, unknown>
  if (item.public_id !== id || typeof item.slug !== 'string' || item.slug.length > 80 || slug.exec(item.slug)?.[0] !== item.slug ||
    !Array.isArray(item.localizations) || item.localizations.length === 0 || item.localizations.length > 2) throw new Error('Invalid API identity')
  const localizations: Localized[] = item.localizations.map(value => {
    if (!value || (value.locale !== 'zh' && value.locale !== 'en') || typeof value.name !== 'string' || !value.name.trim() ||
      (value.summary !== undefined && typeof value.summary !== 'string')) throw new Error('Invalid API localization')
    return { locale: value.locale, name: value.name, summary: value.summary,
      ...(typeof value.body === 'string' && value.body.length <= 10240 ? { body: value.body } : {}) }
  })
  if (new Set(localizations.map(value => value.locale)).size !== localizations.length) throw new Error('Duplicate API localization')
  return { public_id: id, slug: item.slug, localizations, ...decodeSiteProfile(item) }
}

export const readSiteDetail = createServerFn({ method: 'GET' }).validator((input: Lookup) => {
  if (!input || typeof input.publicId !== 'string' || !isPublicID(input.publicId)) throw new Error('Invalid catalog request')
  return input
}).handler(async ({ data }): Promise<Result> => {
  const result = await lookupSiteDetail(data, getRequest().signal)
  if (result.state === 'unavailable') setResponseStatus(503)
  return result
})

export const lookupSiteDetail = createServerOnlyFn(async ({ publicId }: Lookup, signal: AbortSignal): Promise<Result> => {
  try {
    const url = new URL(`/api/v1/sites/${publicId}`, webConfig().api_origin)
    const response = await readCatalogAPI(url, AbortSignal.any([signal, AbortSignal.timeout(readBudget.catalog)]))
    if (response.status !== 200) {
      await response.body?.cancel()
      if (response.status === 404) return { state: 'missing' }
      throw new Error('Catalog API unavailable')
    }
    const payload = await response.json()
    const detail = decode(payload, publicId)
    detail.interactions = !detail.restricted && response.headers.get('x-gofurry-interactions') === 'enabled'
    detail.related = decodeRelated({ items: payload.related ?? [] })
    detail.stats = decodeSiteStats(payload.stats)
    return { state: 'published', detail, ...pageContext() }
  } catch {
    return { state: 'unavailable' }
  }
})
