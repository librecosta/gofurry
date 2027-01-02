import { useEffect, useState } from 'react'
import { Link, useHydrated } from '@tanstack/react-router'
import { CaretRightIcon } from '@phosphor-icons/react/dist/ssr/CaretRight'
import { StackIcon } from '@phosphor-icons/react/dist/ssr/Stack'
import { PromotionStrip } from '../navigation/site-promotion'
import { SegmentedControl } from '../main/ui/choices'
import { InternalLink } from '../main/ui/actions'
import { SectionHeader } from '../main/ui/editorial'
import { criteriaQuery, displayCopy, gamePath, type Criteria, type Home } from './data'
import { GameUpdates, UpcomingGames } from './discovery-lists'
import { GameCard } from './game-card'
import { GameShowcase } from './game-showcase'
import { GenreLinks } from './genre-links'
import { SteamRankings } from './steam-rankings'
import { deliverOverview, type Page } from './load'
import styles from './overview.module.scss'

const copy = {
  en: { released: 'Recently Released', recent: 'Recently Added', free: 'Free to Play', offers: 'Special Offers',
    trending: 'Trending', collections: 'Collections',
    all: 'View all', games: 'Games', empty: 'No games are available yet.' },
  zh: { released: '最近发行', recent: '最近收录', free: '免费游玩', offers: '特惠',
    trending: '热门', collections: '游戏合集',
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
  const delivery = usePromotions(page)
  const { advertising: ads = [], showcase = [] } = delivery ?? {}
  const [lane, select] = useState<'released' | 'recent' | 'free' | 'offers'>('released')
  const lanes = {
    released: { presentation: 'released', criteria: { phase: 'released', sort: 'release_desc' } },
    recent: { presentation: 'added', criteria: {} },
    free: { presentation: 'free', criteria: { price: 'free' } },
    offers: { presentation: 'offer', criteria: { price: 'discount' } },
  } as const
  const link = (criteria: Criteria) => directory + criteriaQuery(criteria)
  const action = (href: string) => ({ label: labels.all, href, internal: true })
  const active = lanes[lane]
  return <div className={styles.layout}>
    <h1 className={styles.visuallyHidden}>{labels.games}</h1>
    {showcase.length > 0 && <GameShowcase items={showcase} locale={locale} />}
    <section className={styles.lane} data-lane={active.presentation} aria-label={labels[lane]}>
      <div className={styles.toolbar}>
        <SegmentedControl label={locale === 'zh' ? '发现游戏' : 'Discover games'} value={lane} onChange={select}
          choices={(['released', 'recent', 'free', 'offers'] as const).map(value => ({ value, label: labels[value] }))} />
        <InternalLink variant="section" to={directory} search={active.criteria}>{labels.all}</InternalLink>
      </div>
      {home[lane].length ? <div className={styles.grid}>
        {home[lane].map(game => <GameCard key={game.public_id} locale={locale} game={game} presentation={active.presentation} />)}
      </div> : <p className={styles.status} role="status">{labels.empty}</p>}
    </section>
    <GenreLinks genres={home.genres} locale={locale} />
    {(home.trending.length > 0 || home.upcoming.length > 0) && <div className={styles.pair}>
      {home.trending.length > 0 && <section className={styles.lane} data-lane="trending" aria-labelledby="overview-trending">
        <SectionHeader title={labels.trending} id="overview-trending" variant="compact" action={action(link({ sort: 'heat_7d' }))} />
        <ol className={styles.gameRows} role="list">{home.trending.map(game => <li key={game.public_id}>
          <GameCard locale={locale} game={game} shape="row" presentation="trending" />
        </li>)}</ol>
      </section>}
      <UpcomingGames items={home.upcoming} locale={locale} />
    </div>}
    {(home.news.length > 0 || home.collections.length > 0) && <div className={styles.pair}>
      <GameUpdates items={home.news} locale={locale} />
      {home.collections.length > 0 && <section aria-labelledby="overview-collections">
        <SectionHeader id="overview-collections" title={labels.collections} variant="compact" action={action(gamePath('collections', locale))} />
        <ul className={styles.collections} role="list">{home.collections.map(item => {
          const name = displayCopy(item, locale)
          return <li key={item.public_id}>
            <Link className={styles.collection} to={gamePath('members', locale, item)} lang={name.locale}>
              <StackIcon size={20} aria-hidden />
              <span>{name.name}</span>
              <CaretRightIcon aria-hidden />
            </Link>
          </li>
        })}</ul>
      </section>}
    </div>}
    {delivery && <PromotionStrip locale={locale} ad={ads.find(item => item.placement === 'games.overview.sidebar' && item.format === 'compact')} />}
    {delivery && <SteamRankings locale={locale} />}
  </div>
}
