import { copy as messages } from './messages'
import { businessQuery, withCampaign } from '../catalog/campaign'
import { createServerFn } from '@tanstack/react-start'
import { getRequest, setResponseStatus } from '@tanstack/react-start/server'
import { notFound, redirect } from '@tanstack/react-router'
import { errorHead, websiteMetadata } from '../catalog/metadata'
import { pageContext, type PageContext } from '../catalog/public-origin.server'
import { defaultLocale, localizedPath } from '../locale-path'
import type { Locale } from '../locale-path'
import { criteriaQuery, directoryPageSize, directorySort, normalizeCriteria, type Criteria, type Directory, type Home } from './data'
import { readDirectory, readHome } from './read.server'

type PageType = 'home' | 'directory'
type Lookup = { page: PageType; locale: Locale; criteria?: Criteria }
type Result = { state: 'unavailable' | 'invalid' } | ({ state: 'ready'; data: Home | Directory } & PageContext)
export type Page = Result & { page: PageType; path: string; locale: Locale; criteria?: Criteria }

const readPage = createServerFn({ method: 'GET' }).validator((input: Lookup) => {
  if (!input || !['home', 'directory'].includes(input.page) || !['en', 'zh'].includes(input.locale)) {
    throw new Error('Invalid Sites page request')
  }
  return input
}).handler(async ({ data: input }): Promise<Result> => {
  try {
    const criteria = input.criteria
    const normalized = normalizeCriteria(criteria ?? {})
    const signal = getRequest().signal
    const data = input.page === 'home' ? await readHome(signal) : await readDirectory({ ...normalized, sort: directorySort(normalized) },
      input.locale, { pageSize: directoryPageSize, signal })
    if (!data) {
      setResponseStatus(400)
      return { state: 'invalid' }
    }
    return { state: 'ready', ...pageContext(), data }
  } catch {
    setResponseStatus(503)
    return { state: 'unavailable' }
  }
})

export async function loadSites(page: PageType, language: string | undefined, pathname: string, rawQuery: string, criteria?: Criteria, signal?: AbortSignal): Promise<Page> {
  const base = page === 'home' ? '/sites' : '/sites/directory'
  if (language !== undefined && language !== 'zh' && language !== 'en') throw notFound()
  const actual = language ? '/' + language + base : base
  if (pathname !== actual && pathname !== actual + '/') throw notFound()
  const locale = language ?? defaultLocale()
  const path = localizedPath(base, locale)
  const query = criteria ? criteriaQuery(criteria) : ''
  if (pathname !== path || businessQuery(rawQuery) !== query) throw redirect({ href: withCampaign(path + query, rawQuery), statusCode: 301, headers: { 'Cache-Control': 'no-store' } })
  const result = await readPage({ data: { page, locale, criteria }, signal })
  return { ...result, page, locale, path, criteria }
}

export function sitesHead(data?: Page) {
  if (!data) return {}
  const { locale, path, criteria } = data
  if (data.state !== 'ready') return errorHead(locale, data.state)
  const zh = locale === 'zh'
  const copy = data.page === 'home' ? {
    title: zh ? '发现兽圈网站 · GoFurry' : 'Discover Furry Websites · GoFurry',
    description: messages[locale].intro,
    keywords: zh ? ['兽圈网站', '兽人社区', '创作工具'] : ['furry websites', 'furry communities', 'creative tools'],
  } : {
    title: zh ? '兽圈网站目录 · GoFurry' : 'Furry Website Directory · GoFurry',
    description: messages[locale].directoryDescription,
    keywords: zh ? ['兽圈网站', '网站目录'] : ['furry websites', 'furry directory'],
  }
  return websiteMetadata({
    ...copy, locale, mode: data.mode, url: new URL(path, data.origin).href,
    collection: true, filtered: !!criteria && !!criteriaQuery(criteria),
  })
}

export function sitesHeaders(data?: Page): Record<string, string> {
  if (data?.state !== 'ready') return { 'Cache-Control': 'no-store', 'X-Robots-Tag': 'noindex' }
  return { 'Cache-Control': 'public, max-age=0, must-revalidate',
    ...(data.criteria && criteriaQuery(data.criteria) ? { 'X-Robots-Tag': 'noindex, follow' } : {}) }
}
