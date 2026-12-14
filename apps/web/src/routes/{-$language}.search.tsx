import { withCampaign } from '../catalog/campaign'
import { createFileRoute, notFound, redirect } from '@tanstack/react-router'
import { createServerFn } from '@tanstack/react-start'
import { getRequest } from '@tanstack/react-start/server'
import { defaultLocale, type Locale } from '../locale-path'
import { normalizeSearchQuery, searchCopy, searchHref } from '../main/search/model'
import { SearchPage } from '../main/search/page'
import { searchCatalog } from '../main/search/read.server'

const readSearchPage = createServerFn({ method: 'GET' }).validator((input: { q: string; locale: Locale }) => {
  if (!input || (input.locale !== 'en' && input.locale !== 'zh')) throw new Error('Invalid search locale')
  return { q: normalizeSearchQuery(input.q), locale: input.locale }
}).handler(({ data }) => data.q ? searchCatalog(data.q, data.locale, 12, getRequest().signal) : undefined)

export const Route = createFileRoute('/{-$language}/search')({
  loaderDeps: ({ search }) => search,
  loader: { staleReloadMode: 'blocking', handler: async ({ params, location, context, abortController }) => {
    const { language } = params
    if (language !== undefined && language !== 'en' && language !== 'zh') throw notFound()
    const locale = language ?? defaultLocale()
    const q = normalizeSearchQuery(new URLSearchParams(location.searchStr).get('q'))
    const href = searchHref(q, locale)
    if (location.pathname !== href.split('?')[0]) throw redirect({ href: withCampaign(href, location.searchStr), statusCode: 301, headers: { 'Cache-Control': 'no-store' } })
    const results = q ? await readSearchPage({ data: { q, locale }, signal: abortController.signal }) : undefined
    return { q, locale, results }
  } },
  headers: () => ({ 'Cache-Control': 'private, no-store', 'X-Robots-Tag': 'noindex, follow' }),
  head: ({ loaderData }) => ({ meta: [
    { title: searchCopy[loaderData?.locale ?? 'en'].title + ' · GoFurry' }, { name: 'robots', content: 'noindex, follow' },
  ] }),
  component: () => {
    const page = Route.useLoaderData()
    return <SearchPage key={page.locale + ':' + page.q} {...page} />
  },
})
