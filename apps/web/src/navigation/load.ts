import { createServerFn } from '@tanstack/react-start'
import { getRequest, setResponseStatus } from '@tanstack/react-start/server'
import { notFound, redirect } from '@tanstack/react-router'
import { websiteMetadata } from '../catalog/metadata'
import { publicOrigin } from '../catalog/public-origin.server'
import { defaultLocale, localizedPath } from '../locale-path'
import type { Locale } from '../locale-path'
import { criteriaQuery, directoryPageSize, directorySort, normalizeCriteria, type Criteria, type Directory, type Home } from './data'
import { readDirectory, readHome } from './read.server'
import { copy } from './messages'

type PageType = 'home' | 'directory'
type Lookup = { page: PageType; locale: Locale; criteria?: Criteria }
type Result = { state: 'unavailable' | 'invalid' } | { state: 'ready'; origin: string; data: Home | Directory }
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
    return { state: 'ready', origin: publicOrigin(), data }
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
  if (pathname !== path || rawQuery !== query) throw redirect({ href: path + query, statusCode: 301, headers: { 'Cache-Control': 'no-store' } })
  const result = await readPage({ data: { page, locale, criteria }, signal })
  return { ...result, page, locale, path, criteria }
}

export function sitesHead(data?: Page) {
  if (!data) return { meta: [{ name: 'robots', content: 'noindex' }] }
  const m = copy[data.locale]
  const title = (data.page === 'home' ? m.homeTitle : m.directory) + ' · GoFurry'
  if (data.state !== 'ready') return { meta: [{ title }, { name: 'robots', content: 'noindex' }] }
  const indexable = !data.criteria || !criteriaQuery(data.criteria)
  const base = data.page === 'home' ? '/sites' : '/sites/directory'
  const canonical = new URL(localizedPath(base, data.locale), data.origin).href
  const meta = websiteMetadata(title, data.page === 'home' ? m.intro : m.directoryDescription, canonical)
  return {
    meta: indexable ? meta : [...meta, { name: 'robots', content: 'noindex, follow' }],
    links: [
      { rel: 'canonical', href: canonical },
      ...(['zh', 'en'] as const).map(locale => ({ rel: 'alternate', hrefLang: locale, href: new URL(localizedPath(base, locale), data.origin).href })),
    ],
  }
}

export function sitesHeaders(data?: Page): Record<string, string> {
  if (data?.state !== 'ready') return { 'Cache-Control': 'no-store', 'X-Robots-Tag': 'noindex' }
  return { 'Cache-Control': 'public, max-age=0, must-revalidate',
    ...(data.criteria && criteriaQuery(data.criteria) ? { 'X-Robots-Tag': 'noindex, follow' } : {}) }
}
