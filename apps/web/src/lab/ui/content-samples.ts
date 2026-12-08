import { createServerFn } from '@tanstack/react-start'
import { getRequest } from '@tanstack/react-start/server'
import { lookupCatalogDetail, type Detail } from '../../catalog/detail-server'
import { entityPath } from '../../catalog/public-path'
import { displayCopy, gamePath, type Game } from '../../games/data'
import { loadGameProfile } from '../../games/profile-load'
import { newsArticleID, profileMediaURL, storyURL, utcDate } from '../../games/profile-data'
import { publishedMediaURL } from '../../games/published-media'
import { readGames } from '../../games/read.server'
import { localizedPath, type Region } from '../../locale-path'
import type { NewsEntry } from '../../main/ui/editorial'
import { safeImageURL, type Home } from '../../navigation/data'
import { categories } from '../../navigation/messages'
import { readHome } from '../../navigation/read.server'
import { webConfig } from '../../web-config.server'

export type ContentSamples = {
  gamesHref: string
  sitesHref: string
  gameCards?: { items: Game[]; region: Region }
  game?: { title: string; href: string; summary?: string; cover?: string }
  site?: { title: string; href: string; summary?: string; category?: string; logo?: string }
  siteOverview?: { region: Region; discovery: Home }
  siteProfile?: { region: Region; detail: Extract<Detail, { kind: 'sites' }> }
  screenshot?: string
  portrait?: string
  news: NewsEntry[]
}

export const readContentSamples = createServerFn({ method: 'GET' }).validator((profile: boolean) => profile === true)
  .handler(async ({ data: includeProfile }): Promise<ContentSamples> => {
  const { region } = webConfig()
  const locale = 'en'
  const signal = getRequest().signal
  const [games, sites] = await Promise.allSettled([
    readGames('home', locale, region, {}, signal),
    readHome(signal),
  ])
  const content: ContentSamples = {
    gamesHref: gamePath('directory', locale, region),
    sitesHref: localizedPath('/sites/directory', locale, region),
    news: [],
  }
  const discovery = sites.status === 'fulfilled' ? sites.value : undefined
  if (discovery) content.siteOverview = { region, discovery }
  const site = discovery && [...discovery.featured, ...discovery.recent].find(item => safeImageURL(item.logo_url, 'logo'))
  if (site) {
    const copy = displayCopy(site, locale)
    if (copy) content.site = {
      title: copy.name, summary: copy.summary, href: entityPath('sites', site.public_id, site.slug, locale, region),
      category: site.primary_category ? categories[site.primary_category].en : undefined,
      logo: safeImageURL(site.logo_url, 'logo'),
    }
    if (includeProfile) {
      const result = await lookupCatalogDetail({ kind: 'sites', publicId: site.public_id, region }, signal)
      if (result.state === 'published' && result.detail.kind === 'sites') content.siteProfile = { region, detail: result.detail }
    }
  }

  if (games.status !== 'fulfilled' || games.value.state !== 'ready' || !('featured' in games.value.data)) return content
  const { featured, recent, free, offers, trending } = games.value.data
  content.gameCards = { region, items: [...new Map([...offers, ...free, ...trending, ...recent].map(item => [item.public_id,item])).values()].slice(0,4) }
  const game = [...featured.map(({ game }) => game), ...recent].find(item => profileMediaURL(item.cover?.thumbnail_url ?? item.cover?.full_url))
  const copy = game && displayCopy(game, locale)
  if (!game || !copy) return content
  const href = entityPath('games', game.public_id, game.slug, locale, region)
  content.game = { title: copy.name, href, summary: copy.summary, cover: profileMediaURL(game.cover?.thumbnail_url ?? game.cover?.full_url) }

  const page = await loadGameProfile({
    publicId: game.public_id,
    slug: game.slug,
    language: region === 'CN' ? locale : undefined,
  }, href, region, signal).catch(() => undefined)
  if (page?.state !== 'ready') return content
  const { profile } = page
  const gallery = profile.gallery_presentation?.items ?? []
  content.screenshot = gallery.filter(item => item.role === 'screenshot')
    .map(item => publishedMediaURL(item.full_url)).find(Boolean)
  content.portrait = gallery.filter(item => item.role === 'library_capsule' || item.role === 'library_capsule_2x')
    .map(item => publishedMediaURL(item.full_url)).find(Boolean)
  content.news = profile.news.items.slice(0, 4).map((item, index) => {
    const articleHref = newsArticleID(item.article_id) ? href + '?article=' + item.article_id + '#news' : storyURL(item)
    return {
      id: item.app_id + ':' + item.gid,
      title: item.title,
      href: articleHref,
      summary: index === 0 ? item.summary : undefined,
      source: copy.name + ' · Steam',
      published: { text: utcDate(item.published_at, locale), dateTime: item.published_at },
      thumbnail: index === 0 && content.game?.cover ? { src: content.game.cover, ratio: 'game', alt: '' } : undefined,
    }
  })
  return content
})
