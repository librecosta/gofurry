import { createServerFn } from '@tanstack/react-start'
import { getRequest } from '@tanstack/react-start/server'
import { publicOrigin } from '../catalog/public-origin.server'
import { displayCopy } from '../games/data'
import { readGames } from '../games/read.server'
import { readHome } from '../navigation/read.server'
import type { Locale } from '../locale-path'
import { webConfig } from '../web-config.server'
import { readFeatured } from './featured.server'

export type HomepageContent = Awaited<ReturnType<typeof readHomepage>>

export const readHomepage = createServerFn({ method: 'GET' }).validator((locale: Locale) => {
  if (locale !== 'en' && locale !== 'zh') throw new Error('Invalid homepage locale')
  return locale
}).handler(async ({ data: locale }) => {
  const { region } = webConfig()
  const signal = getRequest().signal
  const [[sitesRead, gamesRead], featured] = await Promise.all([
    Promise.allSettled([readHome(signal), readGames('home', locale, region, {}, signal)]),
    readFeatured(locale, region, signal),
  ])
  const sites = sitesRead.status === 'fulfilled' ? sitesRead.value : undefined
  const games = gamesRead.status === 'fulfilled' && gamesRead.value.state === 'ready' && 'featured' in gamesRead.value.data
    ? gamesRead.value.data : undefined
  const recent = [
    ...(sites?.recent.map(item => ({ kind: 'sites' as const, item })) ?? []),
    ...(games?.recent.map(item => ({ kind: 'games' as const, item })) ?? []),
  ].flatMap(({ kind, item }) => {
    const publishedAt = item.first_published_at ? Date.parse(item.first_published_at) : NaN
    return Number.isFinite(publishedAt) ? [{ kind, item, publishedAt }] : []
  }).sort((a, b) => b.publishedAt - a.publishedAt).slice(0, 3)

  const gameNames = new Map([
    ...featured.games, ...(games?.featured.map(({ game }) => game) ?? []),
    ...(games?.recent ?? []), ...(games?.upcoming ?? []), ...(games?.released ?? []), ...(games?.offers ?? []),
  ].map(game => [game.public_id, displayCopy(game, locale)]))
  const updates = (games?.news ?? []).flatMap(item => {
    const publishedAt = Date.parse(item.published_at)
    return item.title.trim() && Number.isFinite(publishedAt)
      ? [{ ...item, publishedAt, game: gameNames.get(item.public_id) }] : []
  }).sort((a, b) => b.publishedAt - a.publishedAt).slice(0, 6)

  return {
    origin: publicOrigin(),
    date: Date.now(),
    random: sites?.random,
    heat: sites?.heat.status,
    trending: sites?.heat.status === 'ready' ? sites.trending.filter(site => site.rank !== undefined).slice(0, 3) : [],
    recent,
    recentUnavailable: !sites || !games,
    featured,
    updates,
    upcoming: games?.upcoming.filter(game => game.release_state === 'upcoming').slice(0, 4) ?? [],
  }
})
