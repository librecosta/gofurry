import { useEffect, useState } from 'react'
import { Link, useHydrated } from '@tanstack/react-router'
import { CaretRightIcon } from '@phosphor-icons/react/dist/ssr/CaretRight'
import { StackIcon } from '@phosphor-icons/react/dist/ssr/Stack'
import { Placement } from '../advertising/placement'
import { Link as MainLink } from '../main/ui/actions'
import { SectionHeader } from '../main/ui/editorial'
import { criteriaQuery, displayCopy, gamePath, type Criteria, type Game, type Home } from './data'
import { GameUpdates, UpcomingGames } from './discovery-lists'
import { GameCard } from './game-card'
import { GameShowcase } from './game-showcase'
import { GenreLinks } from './genre-links'
import { usePageMarket } from './page-market'
import { SteamRankings } from './steam-rankings'
import { deliverOverview, type Page } from './load'
import styles from './overview.module.scss'

const copy = {
  en: { released: 'Recently Released', recent: 'Recently Added', free: 'Free to Play', offers: 'Special Offers',
    trending: 'Trending', collections: 'Collections', resources: 'Game Resources',
    all: 'View all', games: 'Games', empty: 'No games are available yet.' },
  zh: { released: '最近发行', recent: '最近收录', free: '免费游玩', offers: '特惠',
    trending: '热门', collections: '游戏合集', resources: '游戏资源',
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
  const rankingMarket = usePageMarket('ranking_market')
  const delivery = usePromotions(page)
  const { advertising: ads = [], showcase = [] } = delivery ?? {}
  const all = (criteria: Criteria) => ({ label: labels.all, href: directory + criteriaQuery(criteria), internal: true })
  type CardProps = Parameters<typeof GameCard>[0]
  function lane(title: string, items: Game[], presentation: NonNullable<CardProps['presentation']>, criteria: Criteria) {
    if (!items.length) return null
    const id = 'overview-' + presentation
    const compact = presentation === 'trending'
    return <section className={styles.lane} data-lane={presentation} aria-labelledby={id}>
      <SectionHeader title={title} id={id} action={all(criteria)} variant={compact ? 'compact' : 'editorial'} />
      {compact ? <ol className={styles.gameRows} role="list">{items.map(game =>
        <li key={game.public_id}><GameCard {...games} game={game} shape="row"
          presentation={presentation} /></li>)}</ol>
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
      <GenreLinks genres={home.genres} locale={locale} />
      {lane(labels.offers, home.offers, 'offer', { price: 'discount' })}
      {!home.released.length && !home.recent.length && !home.free.length && !home.offers.length &&
        <p className={styles.status}>{labels.empty}</p>}
    </div>
    <aside className={styles.aside}>
      {lane(labels.trending, home.trending, 'trending', { sort: 'heat_7d' })}
      <UpcomingGames items={home.upcoming} locale={locale} />
      <div className={styles.advertisement}><Placement items={ads} placement="games.overview.sidebar" format="compact" {...games} /></div>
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
      <GameUpdates items={home.news} locale={locale} />
      {home.resources.length > 0 && <section aria-labelledby="overview-resources">
        <SectionHeader id="overview-resources" title={labels.resources} variant="compact" />
        <div className={styles.resources}>
          {home.resources.map((resource, index) => <MainLink key={index} variant="footer" externalIcon href={resource.url} target="_blank" referrerPolicy="strict-origin">{resource.name}</MainLink>)}
        </div>
      </section>}
    </aside>
    {/* Observe the rankings only after the showcase has established the page height. */}
    <div id="steam-rankings" className={styles.rankings}>{delivery && <SteamRankings {...games} selection={rankingMarket} />}</div>
  </div>
}
