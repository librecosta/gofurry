import { useEffect, useState } from 'react'
import { Link, useHydrated } from '@tanstack/react-router'
import { CaretRightIcon } from '@phosphor-icons/react/dist/ssr/CaretRight'
import { StackIcon } from '@phosphor-icons/react/dist/ssr/Stack'
import { entityPath } from '../catalog/public-path'
import { Placement } from '../advertising/placement'
import { InternalLink, Link as MainLink } from '../main/ui/actions'
import { SectionHeader } from '../main/ui/editorial'
import { MediaFrame } from '../main/ui/media-frame'
import { criteriaQuery, displayCopy, gamePath, mediaURL, type Criteria, type Game, type Home } from './data'
import { GameCard } from './game-card'
import { GameUpdateMeta } from './game-update-meta'
import { GameShowcase } from './game-showcase'
import { GenreLinks } from './genre-links'
import { newsArticleID, utcDate } from './profile-data'
import { SteamRankings } from './steam-rankings'
import { deliverOverview, type Page } from './load'
import styles from './overview.module.scss'

const copy = {
  en: { released: 'Recently Released', recent: 'Recently Added', free: 'Free to Play', offers: 'Special Offers', genres: 'Browse by Genre',
    trending: 'Trending', upcoming: 'Coming Soon', collections: 'Collections', news: 'Game Updates', resources: 'Game Resources',
    all: 'View all', games: 'Games', empty: 'No games are available yet.' },
  zh: { released: '最近发行', recent: '最近收录', free: '免费游玩', offers: '特惠', genres: '按游戏类型浏览',
    trending: '热门', upcoming: '即将发行', collections: '游戏合集', news: '游戏动态', resources: '游戏资源',
    all: '查看全部', games: '游戏', empty: '暂无可展示的游戏。' },
}

// The document carries the first delivery for SSR and hydration. A cached route must
// request a new delivery on each real visit, never during speculative loading.
function usePromotions(page: Page) {
  const hydrated = useHydrated()
  const [delivery, setDelivery] = useState(() => !hydrated && page.state === 'ready'
    ? { advertising: page.advertising ?? [], showcase: page.showcase ?? [] } : undefined)
  const { locale } = page
  const mode = page.state === 'ready' ? page.contentMode : undefined
  useEffect(() => {
    if (delivery || !mode) return
    const controller = new AbortController()
    void deliverOverview({ data: locale, signal: controller.signal }).then(result => {
      if (!controller.signal.aborted) setDelivery(result.mode === mode ? result : { advertising: [], showcase: [] })
    }).catch(() => {
      if (!controller.signal.aborted) setDelivery({ advertising: [], showcase: [] })
    })
    return () => controller.abort()
  }, [delivery, locale, mode])
  return delivery
}

export function GameOverview({ page, home }: { page: Page; home: Home }) {
  const { locale } = page
  const labels = copy[locale]
  const directory = gamePath('directory', locale)
  const games = { locale }
  const delivery = usePromotions(page)
  const { advertising: ads = [], showcase = [] } = delivery ?? {}
  const all = (criteria: Criteria) => ({ label: labels.all, href: directory + criteriaQuery(criteria), internal: true })
  type CardProps = Parameters<typeof GameCard>[0]
  function lane(title: string, items: Game[], presentation: NonNullable<CardProps['presentation']>, criteria: Criteria) {
    if (!items.length) return null
    const id = 'overview-' + presentation
    const compact = presentation === 'trending' || presentation === 'upcoming'
    return <section className={styles.lane} data-lane={presentation} aria-labelledby={id}>
      <SectionHeader title={title} id={id} action={all(criteria)} variant={compact ? 'compact' : 'editorial'} />
      {compact ? <ol className={styles.gameRows} role="list">{items.map((game, index) =>
        <li key={game.public_id}><GameCard {...games} game={game} shape="row" rowMedia="inset"
          rank={presentation === 'trending' ? index + 1 : undefined} presentation={presentation} /></li>)}</ol>
        : <div className={styles.grid}>{items.map(game => <GameCard key={game.public_id} {...games} game={game} presentation={presentation} />)}</div>}
    </section>
  }


  return <div className={styles.layout}>
    <h1 className={styles.visuallyHidden}>{labels.games}</h1>
    <div className={styles.main}>
      {showcase.length > 0 && <div className={styles.showcase}><GameShowcase items={showcase} {...games} /></div>}
      {lane(labels.released, home.released, 'released', { phase: 'released', sort: 'release_desc' })}
      {lane(labels.recent, home.recent, 'added', {})}
      {lane(labels.free, home.free, 'free', { price: 'free' })}
      {lane(labels.offers, home.offers, 'offer', { price: 'discount' })}
      {home.genres.length > 0 && <section aria-labelledby="overview-genres">
        <SectionHeader id="overview-genres" title={labels.genres} action={all({})} />
        <GenreLinks genres={home.genres} {...games} />
      </section>}
      {!home.released.length && !home.recent.length && !home.free.length && !home.offers.length &&
        <p className={styles.status}>{labels.empty}</p>}
    </div>
    <aside className={styles.aside}>
      {lane(labels.trending, home.trending, 'trending', { sort: 'heat_7d' })}
      <div className={styles.advertisement}><Placement items={ads} placement="games.overview.sidebar" format="compact" {...games} /></div>
      {lane(labels.upcoming, home.upcoming, 'upcoming', { phase: 'upcoming', sort: 'upcoming_asc' })}
      {home.collections.length > 0 && <section aria-labelledby="overview-collections">
        <SectionHeader id="overview-collections" title={labels.collections} variant="compact"
          action={{ label: labels.all, internal: true, href: gamePath('collections', locale) }} />
        <ul className={styles.collections} role="list">{home.collections.map(item => {
          const name = displayCopy(item, locale)
          return <li key={item.public_id}>
            <Link className={styles.collection} to={gamePath('members', locale, item)} lang={name.locale}>
              <StackIcon aria-hidden="true" />
              {name.name}
            </Link>
            <CaretRightIcon className={styles.collectionArrow} aria-hidden="true" />
          </li>
        })}</ul>
      </section>}
      {home.news.length > 0 && <section aria-labelledby="overview-updates">
        <SectionHeader id="overview-updates" title={labels.news} variant="compact" />
        <ul className={styles.updates} role="list">{home.news.map(item => {
          const path = entityPath('games', item.public_id, item.slug, locale)
          const name = displayCopy(item, locale)
          const cover = mediaURL(item.game_cover?.thumbnail_url ?? item.game_cover?.full_url)
          return <li key={item.public_id + ':' + item.app_id + ':' + item.gid}>
            <MediaFrame ratio="game" src={mediaURL(item.cover_url) ?? cover} fallbackSrc={cover} alt="" loading="lazy" />
            <div className={styles.updateCopy}>
              <h3>{newsArticleID(item.article_id) ? <InternalLink variant="footer" to={path} search={{ article: item.article_id }} hash="news">{item.title}</InternalLink>
                : <MainLink variant="footer" href={item.url} target="_blank">{item.title}</MainLink>}</h3>
              <GameUpdateMeta to={path} name={name.name} lang={name.locale}>
                <time dateTime={item.published_at}>{utcDate(item.published_at, locale)}</time>
              </GameUpdateMeta>
            </div>
          </li>
        })}</ul>
      </section>}
      {home.resources.length > 0 && <section aria-labelledby="overview-resources">
        <SectionHeader id="overview-resources" title={labels.resources} variant="compact" />
        <div className={styles.resources}>
          {home.resources.map((resource, index) => <MainLink key={index} variant="footer" externalIcon href={resource.url} target="_blank">{resource.name}</MainLink>)}
        </div>
      </section>}
    </aside>
    {/* Observe the rankings only after the showcase has established the page height. */}
    {delivery && <div className={styles.rankings}><SteamRankings {...games} /></div>}
  </div>
}
