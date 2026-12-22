import { readMainContentPreference } from '../../preferences'
import { entityPath } from '../../catalog/public-path'
import { money } from '../../games/profile-data'
import { text } from '../../games/messages'
import { displayCopy, mediaURL } from '../../games/data'
import { readGames } from '../../games/read.server'
import type { Locale } from '../../locale-path'
import { normalizeKeyword } from '../../navigation/data'
import { categories, copy as siteCopy } from '../../navigation/messages'
import { readSiteSearch } from '../../navigation/read.server'
import { normalizeSearchQuery, searchChannels, type CatalogSearch, type SearchGroup, type SearchResult, type SearchUpdate } from './model'
import { siteQueryEncodedLimit } from './query'

const headers = { 'Cache-Control': 'no-store' }

export function relayCatalogSearch(request: Request) {
  const { search, searchParams } = new URL(request.url)
  const locale = searchParams.get('locale')
  const q = normalizeSearchQuery(searchParams.get('q'))
  if (search.length > siteQueryEncodedLimit || searchParams.size !== 2 || !q || (locale !== 'en' && locale !== 'zh')) {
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
    headers: { ...headers, 'Content-Type': 'application/x-ndjson; charset=utf-8', 'X-GoFurry-Content-Mode': readMainContentPreference() },
  })
}

export async function searchCatalog(q: string, locale: Locale, limit: 4 | 12, signal: AbortSignal): Promise<CatalogSearch> {
  const tasks = queryCatalog(q, locale, limit, signal)
  const [sites, games] = await Promise.all([tasks.sites, tasks.games])
  return { sites, games }
}

function queryCatalog(q: string, locale: Locale, limit: 4 | 12, signal: AbortSignal): Record<keyof CatalogSearch, Promise<SearchGroup>> {
  const sites = async (): Promise<SearchResult[]> => {
    const items = await readSiteSearch(normalizeKeyword(q), locale, limit, signal)
    return items.map(item => {
      return {
        href: entityPath('sites', item.public_id, item.slug, locale), name: item.name, locale: item.locale,
        detail: item.primary_category ? categories[item.primary_category][locale] : siteCopy[locale].uncategorized,
        image: item.logo_url, operatingStatus: item.operating_status,
      }
    })
  }
  const games = async (): Promise<SearchResult[]> => {
    if (Array.from(q).length > 100) return []
    const result = await readGames('directory', locale, { q }, signal, { limit })
    if (result.state !== 'ready' || !('items' in result.data) || result.data.items.length > limit) throw new Error('Invalid game search response')
    return result.data.items.map(item => {
      const copy = displayCopy(item, locale)
      const game = 'editorial_tags' in item ? item : undefined
      const amount = game?.price_summary?.amounts
      return {
        href: entityPath('games', item.public_id, item.slug, locale), name: copy.name, locale: copy.locale,
        price: game?.free_distribution ? text[locale].free : amount ? money(amount.final, amount.currency, locale, 'symbol') : undefined,
        detail: game?.editorial_tags.slice(0, 2).map(tag => tag.name).join(' · '),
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
