import { createServerFn } from '@tanstack/react-start'
import { getRequest } from '@tanstack/react-start/server'
import { publicOrigin } from '../catalog/public-origin.server'
import { readGames } from '../games/read.server'
import { readHome } from '../navigation/read.server'
import type { Locale } from '../locale-path'
import { webConfig } from '../web-config.server'
import { readHomepageEditorial } from './editorial.server'

export type HomepageContent = Awaited<ReturnType<typeof readHomepage>>

export const readHomepage = createServerFn({ method: 'GET' }).validator((locale: Locale) => {
  if (locale !== 'en' && locale !== 'zh') throw new Error('Invalid homepage locale')
  return locale
}).handler(async ({ data: locale }) => {
  const { region } = webConfig()
  const signal = getRequest().signal
  const [sitesRead, gamesRead, editorialRead] = await Promise.allSettled([
    readHome(signal),
    readGames('home', locale, region, {}, signal),
    readHomepageEditorial(locale, signal),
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


  return {
    origin: publicOrigin(),
    date: Date.now(),
    random: sites?.random,
    heat: sites?.heat.status,
    trending: sites?.heat.status === 'ready' ? sites.trending.filter(site => site.rank !== undefined).slice(0, 3) : [],
    recent,
    recentUnavailable: !sites || !games,
    editorial: editorialRead.status === 'fulfilled' ? editorialRead.value : undefined,
    updates: games?.news ?? [],
    upcoming: games?.upcoming.filter(game => game.release_state === 'upcoming').slice(0, 4) ?? [],
  }
})
