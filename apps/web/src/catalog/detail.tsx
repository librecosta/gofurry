import type { PageContext } from './public-origin.server'
import { categories } from '../navigation/messages'
import { siteBreadcrumbs } from './site-profile-messages'
import { withCampaign } from './campaign'
import { notFound, redirect } from '@tanstack/react-router'
import { defaultLocale } from '../locale-path'
import type { Locale } from '../locale-path'
import { readSiteDetail, type SiteDetail } from './detail-server'
import { errorHead, pageTitle, publicSummary, websiteMetadata } from './metadata'
import { entityPath, isPublicID } from './public-path'
import styles from './detail.module.scss'

export type CatalogParams = { language?: string; publicId: string; slug?: string }
type DetailPage = PageContext & { state: 'published'; detail: SiteDetail; locale: Locale }
export type DetailPageData = DetailPage | { state: 'unavailable'; locale: Locale }

export async function loadSiteDetail(params: CatalogParams, pathname: string, search: string, signal?: AbortSignal): Promise<DetailPageData> {
  const { language, publicId } = params
  // TanStack can also match a route as a prefix of a longer unknown path.
  if (!/^\/(?:(?:en|zh)\/)?sites\/[^/]+(?:\/[^/]+)?\/?$/.test(pathname)) throw notFound()
  if ((language !== undefined && language !== 'en' && language !== 'zh') || !isPublicID(publicId)) throw notFound()
  const locale = language ?? defaultLocale()
  const result = await readSiteDetail({ data: { publicId }, signal })
  if (result.state === 'missing') throw notFound()
  if (result.state === 'unavailable') return { state: 'unavailable', locale }
  const { detail } = result
  const path = entityPath('sites', publicId, detail.slug, locale)
  if (pathname !== path) {
    const params = new URLSearchParams(search)
    const review = params.get('review') ?? ''
    const target = isPublicID(review) ? path + '?review=' + review
      : params.get('tab') === 'reviews' ? path + '#reviews' : path
    throw redirect({ href: withCampaign(target, search), statusCode: 301, headers: { 'Cache-Control': 'no-store' } })
  }
  return { ...result, locale }
}

export function detailHeaders(data: DetailPageData | undefined): Record<string, string> {
  return data?.state === 'published' && data.detail.localizations.some(item => item.locale === data.locale)
    ? { 'Cache-Control': 'public, max-age=0, must-revalidate' }
    : { 'Cache-Control': 'no-store' }
}

export function detailHead(data: DetailPageData | undefined) {
  if (!data) return {}
  if (data.state !== 'published') return errorHead(data.locale, data.state)
  const { detail, locale, origin } = data
  const zh = locale === 'zh'
  const display = detail.localizations.find(entry => entry.locale === locale) ?? detail.localizations[0]
  const name = display.name
  const category = detail.primaryCategory
  const url = new URL(entityPath('sites', detail.public_id, detail.slug, locale), origin).href
  // Unlocking a visit must never make its destination or artwork a public preview.
  const shareable = detail.contentRating === 'sfw' && detail.visitAllowed && !detail.restricted
  const official = shareable ? detail.addresses.find(a => a.kind === 'primary')?.url : undefined
  return websiteMetadata({
    locale, url, languages: detail.localizations.map(item => item.locale),
    title: pageTitle(name),
    description: publicSummary(display.summary, zh ? `查看${name}的网站资料与运营状态。` : `Explore the website profile and operating status of ${name}.`),
    keywords: [name, ...(category ? [categories[category][locale]] : []), zh ? '兽圈网站' : 'furry websites'],
    cover: shareable ? detail.cover ?? detail.logo : undefined,
    entity: { '@type': 'WebSite', name, url: official },
    breadcrumbs: [...siteBreadcrumbs(locale, category), { label: name, href: url }],
  })
}

export function MissingDetail() {
  return <section className={styles.detail}><h1>404</h1><p lang="zh">找不到此页面。</p><p lang="en">This page was not found.</p></section>
}
