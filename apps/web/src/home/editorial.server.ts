import { readBudget } from '../catalog/read-budgets'
import { isPublicID } from '../catalog/public-path'
import { publicSlug } from '../games/data'
import { editorialLabel, game, record } from '../games/contracts'
import type { Home, Game } from '../games/data'
import type { Locale } from '../locale-path'
import { news } from '../games/read.server'
import { decodeCards, type Card } from '../navigation/data'
import { webConfig } from '../web-config.server'
import { readCatalogAPI } from '../catalog/read-api.server'

type Addition = { kind: 'sites' | 'games'; public_id: string; slug: string; locale: Locale; name: string }

function addition(value: unknown): value is Addition {
  return record(value) && (value.kind === 'sites' || value.kind === 'games') &&
    typeof value.public_id === 'string' && isPublicID(value.public_id) &&
    typeof value.slug === 'string' && publicSlug.test(value.slug) &&
    (value.locale === 'en' || value.locale === 'zh') && typeof value.name === 'string' && !!value.name
}

type HomepageEditorial = {
  recent: Addition[]
  featured_sites: Card[]
  trending: Card[]
  random: Card[]
  games: Pick<Home, 'released' | 'offers' | 'free' | 'trending' | 'upcoming' | 'genres' | 'news'> & { featured: Game[] }
}

export async function readHomepageEditorial(locale: Locale, signal: AbortSignal): Promise<HomepageEditorial> {
  const { api_origin } = webConfig()
  const url = new URL('/api/v1/homepage/editorial', api_origin)
  url.searchParams.set('locale', locale)
  const response = await readCatalogAPI(url, AbortSignal.any([signal, AbortSignal.timeout(readBudget.catalog)]))
  if (!response.ok) {
    await response.body?.cancel()
    throw new Error('Homepage editorial unavailable')
  }
  const value: unknown = await response.json()
  if (!record(value) || !record(value.games)) throw new Error('Invalid homepage response')
  if (!Array.isArray(value.recent) || value.recent.length > 8 || !value.recent.every(addition)) {
    throw new Error('Invalid homepage additions')
  }
  const games = value.games
  if (!Array.isArray(games.featured) || games.featured.length > 16 || !games.featured.every(game) ||
    !Array.isArray(games.trending) || games.trending.length > 6 || !games.trending.every(game) ||
    !['released', 'offers', 'free', 'upcoming'].every(key =>
      Array.isArray(games[key]) && games[key].every(game)) ||
    !Array.isArray(games.genres) || !games.genres.every(editorialLabel) ||
    !Array.isArray(games.news) || !games.news.every(news)) throw new Error('Invalid homepage games')
  return {
    recent: value.recent,
    featured_sites: decodeCards(value.featured_sites, 24),
    trending: decodeCards(value.trending, 6),
    random: decodeCards(value.random, 3),
    games: games as HomepageEditorial['games'],
  }
}
