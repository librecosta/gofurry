import { createServerFn } from '@tanstack/react-start'
import { getRequest } from '@tanstack/react-start/server'
import { publicOrigin } from '../catalog/public-origin.server'
import { displayCopy } from '../games/data'
import { text as gameCopy } from '../games/messages'
import { readGames } from '../games/read.server'
import { readHome } from '../navigation/read.server'
import { categories } from '../navigation/messages'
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
    readGames('home', locale, region, {}, signal, { homepage: true }),
    readHomepageEditorial(locale, signal),
  ])
  const sites = sitesRead.status === 'fulfilled' ? sitesRead.value : undefined
  const games = gamesRead.status === 'fulfilled' && gamesRead.value.state === 'ready' && 'trending' in gamesRead.value.data
    ? gamesRead.value.data : undefined
  const editorial = editorialRead.status === 'fulfilled' ? editorialRead.value : undefined
  const recent = [
    ...(sites?.recent.map(item => ({ kind: 'sites' as const, item })) ?? []),
    ...(games?.recent.map(item => ({ kind: 'games' as const, item })) ?? []),
  ].flatMap(row => {
    const publishedAt = row.item.first_published_at ? Date.parse(row.item.first_published_at) : NaN
    return Number.isFinite(publishedAt) ? [{ ...row, publishedAt }] : []
  }).sort((a, b) => b.publishedAt - a.publishedAt).slice(0, 5).map(({ kind, item }) => {
    const { public_id, slug } = item
    const label = displayCopy(item, locale)
    const entry = { kind, public_id, slug, name: label.name, language: label.locale }
    if (kind === 'sites') {
      const category = item.primary_category ? categories[item.primary_category][locale] : undefined
      const tag = item.tags.map(code => sites?.tag_registry.find(term => term.code === code)).find(term => term)
      return { ...entry, context: category, tag: tag?.[locale], operatingStatus: item.operating_status }
    }
    const platforms = [...new Set(item.platforms.map(platform => platform.platform_code))]
    const context = platforms.map(code => code === 'steam' || code === 'itch_io' ? gameCopy[locale][code] : code).join(' · ')
    return { ...entry, context, tag: item.editorial_tags[0]?.name, operatingStatus: undefined }
  })

  return {
    origin: publicOrigin(),
    date: Date.now(),
    random: sites ? sites.random[0] ?? null : undefined,
    heat: sites?.heat.status,
    trending: sites?.heat.status === 'ready' ? sites.trending.filter(site => site.rank !== undefined).slice(0, 4) : [],
    recent,
    recentUnavailable: !sites || !games,
    editorial,
    gameTrending: games?.trending.slice(0, 4) ?? [],
    updates: games?.news ?? [],
    upcoming: games?.upcoming.filter(game => game.release_state === 'upcoming').slice(0, 4) ?? [],
  }
})
