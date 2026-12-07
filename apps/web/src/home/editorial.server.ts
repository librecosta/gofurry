import { editorialLabel, gameCardSummary } from '../games/read.server'
import type { EditorialLabel, GameCardSummary } from '../games/data'
import type { Locale } from '../locale-path'
import { categoryCodes } from '../navigation/contracts'
import { decodeCards, type Card } from '../navigation/data'
import { webConfig } from '../web-config.server'
import { readCatalogAPI } from '../catalog/read-api.server'

type HomepageEditorial = {
  featured_sites: Card[]
  featured_games: GameCardSummary[]
  explore_sites: EditorialLabel[]
  explore_games: EditorialLabel[]
}

export async function readHomepageEditorial(locale: Locale, signal: AbortSignal): Promise<HomepageEditorial> {
  const { api_origin, region } = webConfig()
  const url = new URL('/api/v1/homepage/editorial', api_origin)
  url.searchParams.set('locale', locale)
  const response = await readCatalogAPI(url, AbortSignal.any([signal, AbortSignal.timeout(3000)]))
  if (!response.ok || response.headers.get('x-gofurry-region') !== region ||
      response.headers.get('x-gofurry-content-mode') !== 'SFW') {
    await response.body?.cancel()
    throw new Error('Homepage editorial unavailable')
  }
  const value: unknown = await response.json()
  if (!value || typeof value !== 'object' || !('featured_sites' in value) ||
      !('featured_games' in value) || !Array.isArray(value.featured_games) ||
      value.featured_games.length > 6 || !value.featured_games.every(gameCardSummary) ||
      !('explore_sites' in value) || !Array.isArray(value.explore_sites) ||
      !value.explore_sites.every(item => editorialLabel(item) && categoryCodes.some(code => code === item.code)) ||
      !('explore_games' in value) || !Array.isArray(value.explore_games) || !value.explore_games.every(editorialLabel)) {
    throw new Error('Invalid homepage editorial response')
  }
  return {
    featured_sites: decodeCards(value.featured_sites, 6),
    featured_games: value.featured_games,
    explore_sites: value.explore_sites,
    explore_games: value.explore_games,
  }
}
