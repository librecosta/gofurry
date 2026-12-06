import { entityPath } from '../../catalog/public-path'
import { displayCopy, mediaURL } from '../../games/data'
import { text as gameCopy } from '../../games/messages'
import { readGames } from '../../games/read.server'
import type { Locale } from '../../locale-path'
import { emptyCriteria, normalizeKeyword } from '../../navigation/data'
import { categories, copy as siteCopy } from '../../navigation/messages'
import { navigationRegion, readDirectory } from '../../navigation/read.server'
import { normalizeSearchQuery, searchChannels, type CatalogSearch, type SearchGroup, type SearchResult, type SearchUpdate } from './model'

const headers = { 'Cache-Control': 'no-store', 'X-GoFurry-Content-Mode': 'SFW' }

export function relayCatalogSearch(request: Request) {
  const { search, searchParams } = new URL(request.url)
  const locale = searchParams.get('locale')
  const q = normalizeSearchQuery(searchParams.get('q'))
  if (search.length > 2048 || searchParams.size !== 2 || !q || (locale !== 'en' && locale !== 'zh')) {
    return new Response(null, { status: 400, headers })
  }
  const cancel = new AbortController()
  const signal = AbortSignal.any([request.signal, cancel.signal])
  const tasks = queryCatalog(q, locale, 4, signal)
  const encoder = new TextEncoder()
  const stream = new ReadableStream({
    start(stream) {
      return Promise.all(searchChannels.map(async channel => {
        const result = await tasks[channel]
        if (signal.aborted) return
        const update: SearchUpdate = { channel, result }
        stream.enqueue(encoder.encode(JSON.stringify(update) + '\n'))
      })).then(() => {
        if (!cancel.signal.aborted) stream.close()
      })
    },
    cancel: () => cancel.abort(),
  })
  return new Response(stream, {
    headers: { ...headers, 'Content-Type': 'application/x-ndjson; charset=utf-8', 'X-GoFurry-Region': navigationRegion() },
  })
}

export async function searchCatalog(q: string, locale: Locale, limit: 4 | 12, signal: AbortSignal): Promise<CatalogSearch> {
  const tasks = queryCatalog(q, locale, limit, signal)
  const [sites, games] = await Promise.all([tasks.sites, tasks.games])
  return { sites, games }
}

function queryCatalog(q: string, locale: Locale, limit: 4 | 12, signal: AbortSignal): Record<keyof CatalogSearch, Promise<SearchGroup>> {
  const region = navigationRegion()
  const sites = async (): Promise<SearchResult[]> => {
    const result = await readDirectory({ ...emptyCriteria, q: normalizeKeyword(q) }, locale, { pageSize: limit, signal })
    if (!result || result.items.length > limit) throw new Error('Invalid site search response')
    return result.items.map(item => {
      const copy = displayCopy(item, locale)
      return {
        href: entityPath('sites', item.public_id, item.slug, locale, region), name: copy.name, locale: copy.locale,
        detail: item.primary_category ? categories[item.primary_category][locale] : siteCopy[locale].uncategorized,
        image: item.logo_url,
      }
    })
  }
  const games = async (): Promise<SearchResult[]> => {
    const result = await readGames('directory', locale, region, { q }, signal, { limit })
    if (result.state !== 'ready' || !('items' in result.data) || result.data.items.length > limit) throw new Error('Invalid game search response')
    return result.data.items.map(item => {
      const copy = displayCopy(item, locale)
      const game = 'genres' in item ? item : undefined
      return {
        href: entityPath('games', item.public_id, item.slug, locale, region), name: copy.name, locale: copy.locale,
        detail: game?.genres.map(genre => gameCopy[locale][genre]).filter(Boolean).slice(0, 2).join(' · '),
        image: mediaURL(game?.cover?.thumbnail_url ?? game?.cover?.full_url),
      }
    })
  }
  return { sites: searchGroup(sites()), games: searchGroup(games()) }
}

async function searchGroup(result: Promise<SearchResult[]>): Promise<SearchGroup> {
  try { return { items: await result } }
  catch { return { error: true } }
}
