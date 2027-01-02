import type { PageContext } from '../catalog/public-origin.server'
import { withCampaign } from '../catalog/campaign'
import { notFound, redirect } from '@tanstack/react-router'
import { errorHead, excludedHead, pageTitle, websiteMetadata } from '../catalog/metadata'
import { isPublicID } from '../catalog/public-path'
import { entityPath } from '../catalog/public-path'
import { defaultLocale, localizedPath } from '../locale-path'
import type { Locale } from '../locale-path'
import { validYear, yearbookPath } from './path'
import { readYearbook, type Snapshot } from './read'
import { yearbookCopy as copy } from './messages'

type Params = { language?: string; publicId: string; slug: string; year: string }
export type Page = { state: 'unavailable'; locale: Locale } | (PageContext & { state: 'available'; snapshot: Snapshot; locale: Locale })

export async function loadYearbook(params: Params, pathname: string, search: string, signal?: AbortSignal): Promise<Page> {
  const { language, publicId, year: rawYear } = params
  if (!/^\/(?:(?:en|zh)\/)?sites\/[^/]+\/[^/]+\/yearbook\/[0-9]{4}\/?$/.test(pathname) ||
    (language !== undefined && language !== 'en' && language !== 'zh') || !isPublicID(publicId) ||
    !/^[0-9]{4}$/.test(rawYear) || !validYear(Number(rawYear))) throw notFound()
  const locale = language ?? defaultLocale()
  const year = Number(rawYear)
  const result = await readYearbook({ data: { id: publicId, year }, signal })
  if (result.state === 'missing') throw notFound()
  if (result.state === 'unavailable') return { state: 'unavailable', locale }
  const { snapshot } = result
  const canonicalPath = yearbookPath(publicId, snapshot.slug, year, locale)
  if (pathname !== canonicalPath) throw redirect({ href: withCampaign(canonicalPath, search), statusCode: 301, headers: { 'Cache-Control': 'no-store' } })
  return { ...result, locale }
}

export function yearbookHeaders(data?: Page): Record<string, string> {
  return data?.state === 'available' && data.snapshot.document.names.some(item => item.locale === data.locale)
    ? { 'Cache-Control': 'public, max-age=0, must-revalidate' }
    : { 'Cache-Control': 'no-store' }
}

export function yearbookBreadcrumbs(snapshot: Snapshot, locale: Locale, name: string) {
  return [
    { label: copy[locale].directory, href: localizedPath('/sites/directory', locale), internal: true },
    { label: snapshot.current_names.find(n => n.locale === locale)?.name ?? name,
      href: entityPath('sites', snapshot.public_id, snapshot.slug, locale), internal: true },
  ]
}

export function yearbookHead(data?: Page) {
  if (!data) return {}
  if (data.state !== 'available') return errorHead(data.locale, data.state)
  const { snapshot, locale, origin } = data
  // Site archives, unlike the parent profiles, require anonymous discovery access.
  if (snapshot.content_rating !== 'sfw') return excludedHead(pageTitle(copy[locale].yearbook(snapshot.year)))
  const { public_id, slug, year, document } = snapshot
  const name = (document.names.find(n => n.locale === locale) ?? document.names[0]).name
  const url = new URL(yearbookPath(public_id, slug, year, locale), origin).href
  const m = copy[locale]
  return websiteMetadata({
    locale, url, languages: document.names.map(n => n.locale),
    title: pageTitle(name + ' - ' + m.yearbook(year)), description: m.description(name, year),
    keywords: [name, String(year), locale === 'zh' ? '网站年鉴' : 'site yearbook'],
    breadcrumbs: [...yearbookBreadcrumbs(snapshot, locale, name), { label: m.yearbook(year), href: url }],
  })
}
