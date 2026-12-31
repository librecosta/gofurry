import { isMarket } from './markets'
import { text as messages } from './messages'
import { businessQuery, withCampaign } from '../catalog/campaign'
import { errorHead, pageTitle, publicSummary, websiteMetadata } from '../catalog/metadata'
import { isPublicID } from '../catalog/public-path'
import { createServerFn } from '@tanstack/react-start'
import { getRequest, setResponseStatus } from '@tanstack/react-start/server'
import { notFound, redirect } from '@tanstack/react-router'
import { defaultLocale } from '../locale-path'
import type { Locale } from '../locale-path'
import { publicOrigin } from '../catalog/public-origin.server'
import { readMainContentPreference, type MainContentPreference } from '../preferences'
import { criteriaQuery, directoryPageSize, displayCopy, gamePath, parseCriteria, type Collection, type CollectionList, type Criteria, type Directory, type Home, type Kind } from './data'
import { readGames, readOverviewPromotions } from './read.server'
import type { Delivery } from '../advertising/delivery'
import type { ShowcaseSlide } from './game-showcase'

type Lookup = { kind: Kind; locale: Locale; query: string; id?: string }
type Result = { state: 'unavailable' | 'invalid' | 'missing' } | {
  state: 'ready'; origin: string; data: Home | Directory | CollectionList | Collection; contentMode: MainContentPreference;
  advertising?: Delivery[]; showcase?: ShowcaseSlide[]
}
export type Page = Result & { kind: Kind; locale: Locale; path: string; criteria: Criteria; query: string }

// Only real SPA visits request a delivery. The initial document includes it in the SSR read.
export const deliverOverview = createServerFn({ method: 'GET' }).validator((locale: Locale) => {
  if (locale !== 'zh' && locale !== 'en') throw new Error('Invalid overview locale')
  return locale
}).handler(async ({ data }) => ({
  mode: readMainContentPreference(),
  ...await readOverviewPromotions(getRequest(), data),
}))

export const readGamePage = createServerFn({ method: 'GET' }).validator((input: Lookup) => {
  if (!input || !['home','directory','collections','members'].includes(input.kind) || !['en','zh'].includes(input.locale) ||
      typeof input.query !== 'string' ||
      (input.kind === 'members' && !isPublicID(input.id ?? ''))) throw new Error('Invalid game page request')
  return input
}).handler(async ({ data: input }): Promise<Result> => {
  const contentMode = readMainContentPreference()
  const request = getRequest()
  const original = new URL(request.url)
  // SSR search normalization can merge repeated keys or repair invalid escapes.
  const criteria = parseCriteria(input.query, input.kind)
  const normalized = !original.pathname.startsWith('/_serverFn/') && original.search !== input.query
  if (!criteria || (normalized && !parseCriteria(original.search, input.kind))) {
    setResponseStatus(400)
    return { state: 'invalid' }
  }
  try {
    const [result, promotions] = await Promise.all([
      readGames(input.kind, input.locale, input.kind === 'members' ? { ...criteria, view: criteria.view ?? 'timeline' } : criteria, request.signal, {
        id: input.id, limit: input.kind === 'directory' ? directoryPageSize : undefined,
      }),
      input.kind === 'home' && !original.pathname.startsWith('/_serverFn/') ? readOverviewPromotions(request, input.locale) : undefined,
    ])
    if (result.state === 'missing') return result
    if (result.state === 'invalid') {
      setResponseStatus(400)
      return result
    }
    return { ...result, origin: publicOrigin(), contentMode, ...promotions }
  } catch {
    setResponseStatus(503)
    return { state: 'unavailable' }
  }
})

export async function loadGames(kind: Kind, params: { language?: string; publicId?: string; slug?: string },
  pathname: string, search: string, signal: AbortSignal): Promise<Page> {
  const query = businessQuery(search)
  const { language, publicId, slug } = params
  if (language !== undefined && language !== 'zh' && language !== 'en') throw notFound()
  const locale = language ?? defaultLocale()
  const base = kind === 'members' ? '/games/collections/' + publicId + (slug ? '/' + slug : '') : '/games' + (kind === 'home' ? '' : '/' + kind)
  const actual = (language ? '/' + language : '') + base
  if ((pathname !== actual && pathname !== actual + '/') || (kind === 'members' && !isPublicID(publicId ?? ''))) throw notFound()
  const criteria = parseCriteria(query, kind)
  // Validate URL state before canonicalizing. The server also validates keyset cursors.
  const result = await readGamePage({ data: { kind, locale, query, id: publicId }, signal })
  if (result.state === 'missing') throw notFound()
  const collection = result.state === 'ready' && 'members' in result.data ? result.data : undefined
  const path = kind === 'members' && !collection ? pathname : gamePath(kind, locale, collection)
  // The ranking selector never changes the discovery cards or their regions.
  const ranking = kind === 'home' ? new URLSearchParams(query).get('ranking_market') : null
  const canonical = isMarket(ranking) ? '?ranking_market=' + ranking : criteriaQuery(criteria ?? {})
  if (result.state === 'ready' && criteria && (path !== pathname || canonical !== query)) {
    throw redirect({ href: withCampaign(path + canonical, search), statusCode: 301, headers: { 'Cache-Control': 'no-store' } })
  }
  return { ...result, kind, locale, path, query, criteria: criteria ?? {} }
}

export function gameHead(page?: Page) {
  if (!page) return {}
  const { locale, kind } = page
  if (page.state !== 'ready') return errorHead(locale, page.state === 'invalid' ? 'invalid' : 'unavailable')
  const collection = 'members' in page.data ? page.data : undefined
  const label = collection && displayCopy(collection, locale)
  const zh = locale === 'zh'
  const copy = label ? {
    title: pageTitle(label.name),
    description: publicSummary(label.summary, zh ? '浏览「' + label.name + '」收录的游戏与时间线。' : 'Explore the games in ' + label.name + ' and follow their release timeline.'),
    keywords: [label.name, zh ? '游戏合集' : 'game collection'],
  } : kind === 'collections' ? {
    title: zh ? '游戏合集 - GoFurry' : 'Game Collections - GoFurry',
    description: messages[locale].collectionsDescription,
    keywords: zh ? ['游戏合集', '兽圈游戏'] : ['game collections', 'furry games'],
  } : kind === 'directory' ? {
    title: zh ? '兽圈游戏目录 - GoFurry' : 'Furry Game Directory - GoFurry',
    description: messages[locale].directoryIntro,
    keywords: zh ? ['兽圈游戏', '游戏目录'] : ['furry games', 'game directory'],
  } : {
    title: zh ? '兽圈游戏 - GoFurry' : 'Furry Games - GoFurry',
    description: messages[locale].intro,
    keywords: zh ? ['兽圈游戏', '游戏动态'] : ['furry games', 'game updates'],
  }
  return websiteMetadata({
    ...copy, locale, url: new URL(page.path, page.origin).href,
    languages: collection?.localizations.map(item => item.locale), filtered: !!criteriaQuery({ ...page.criteria, sort: undefined, view: undefined }), collection: true,
  })
}

export function gameHeaders(page?: Page): Record<string,string> {
  if (page?.state !== 'ready') return { 'Cache-Control': 'no-store' }
  return {
    'Cache-Control': page.contentMode === 'NSFW' ? 'private, no-store' : 'public, max-age=0, must-revalidate',
    Vary: 'Cookie',
  }
}
