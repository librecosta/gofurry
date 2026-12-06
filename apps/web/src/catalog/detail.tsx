import { notFound, redirect } from '@tanstack/react-router'
import { defaultLocale } from '../locale-path'
import type { Locale, Region } from '../locale-path'
import { isPublicID, readCatalogDetail, type Detail, type Kind } from './detail-server'
import { entityPath } from './public-path'
import styles from './detail.module.scss'

export type CatalogParams = { language?: string; publicId: string; slug?: string }
type DetailPage = {
  state: 'published'
  detail: Detail
  locale: Locale
  region: Region
  canonical?: string
  alternatives: { locale: Locale; path: string; url: string }[]
}
export type DetailPageData = DetailPage | { state: 'unavailable'; locale: Locale; region: Region }

export async function loadDetail(kind: Kind, params: CatalogParams, pathname: string, region: Region): Promise<DetailPageData> {
  const { language, publicId } = params
  // TanStack can also match a route as a prefix of a longer unknown path.
  if (!/^\/(?:(?:en|zh)\/)?(?:sites|games)\/[^/]+(?:\/[^/]+)?\/?$/.test(pathname)) throw notFound()
  if ((language !== undefined && language !== 'en' && language !== 'zh') || !isPublicID(publicId)) throw notFound()
  // Bare decimal legacy keys stay unmapped until an audited import. Full
  // typed paths also support the rare all-decimal 16-character Public ID.
  if (params.slug === undefined && /^[1-9][0-9]*$/.test(publicId)) throw notFound()
  const locale = language ?? defaultLocale(region)
  const result = await readCatalogDetail({ data: { kind, publicId, region } })
  if (result.state === 'missing') throw notFound()
  if (result.state === 'unavailable') return { state: 'unavailable', locale, region }
  const { detail, origin } = result
  const path = entityPath(kind, publicId, detail.slug, locale, region)
  if (pathname !== path) throw redirect({ href: path, statusCode: 301, headers: { 'Cache-Control': 'no-store' } })
  const alternatives = detail.localizations.map(entry => {
    const path = entityPath(kind, publicId, detail.slug, entry.locale, region)
    return { locale: entry.locale, path, url: new URL(path, origin).href }
  })
  return { state: 'published', detail, locale, region, canonical: alternatives.find(entry => entry.locale === locale)?.url, alternatives }
}

export function detailHeaders(data: DetailPageData | undefined): Record<string, string> {
  return data?.state === 'published' && data.canonical && (data.detail.kind !== 'sites' || data.detail.reviewed)
    ? { 'Cache-Control': 'public, max-age=0, must-revalidate' }
    : { 'Cache-Control': 'no-store', 'X-Robots-Tag': 'noindex' }
}

export function detailHead(data: DetailPageData | undefined) {
  if (data?.state !== 'published') return { meta: [{ name: 'robots', content: 'noindex' }] }
  const translation = data.detail.localizations.find(entry => entry.locale === data.locale)
  const name = (translation ?? data.detail.localizations[0])?.name ?? data.detail.public_id
  const reviewed = data.detail.kind !== 'sites' || data.detail.reviewed
  return {
    meta: [
      { title: name },
      ...(reviewed && translation?.summary ? [{ name: 'description', content: translation.summary }] : []),
      ...(!reviewed || !translation ? [{ name: 'robots', content: 'noindex' }] : []),
    ],
    links: [
      ...(data.canonical ? [{ rel: 'canonical', href: data.canonical }] : []),
      ...(reviewed ? data.alternatives.map(item => ({ rel: 'alternate', hrefLang: item.locale, href: item.url })) : []),
    ],
  }
}

export function MissingDetail() {
  return <section className={styles.detail}><h1>404</h1><p lang="zh">找不到此页面。</p><p lang="en">This page was not found.</p></section>
}
