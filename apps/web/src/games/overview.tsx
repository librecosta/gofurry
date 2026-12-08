import { Link } from '@tanstack/react-router'
import { entityPath } from '../catalog/public-path'
import { Placement } from '../advertising/placement'
import { InternalLink, Link as MainLink } from '../main/ui/actions'
import { SectionHeader } from '../main/ui/editorial'
import { MediaFrame } from '../main/ui/media-frame'
import { criteriaQuery, displayCopy, gamePath, mediaURL, type Criteria, type Game, type Home } from './data'
import { GameCard } from './game-card'
import { GameShowcase } from './game-showcase'
import { utcDate } from './profile-data'
import { SteamRankings } from './steam-rankings'
import type { Page } from './load'
import styles from './overview.module.scss'

const copy = {
  en: { released: 'Recently Released', recent: 'Recently Added', free: 'Free to Play', offers: 'Special Offers', genres: 'Browse by Genre',
    trending: 'Trending', upcoming: 'Coming Soon', collections: 'Collections', news: 'Game Updates', resources: 'Game Resources',
    all: 'View all', games: 'Games', empty: 'No games are available yet.' },
  zh: { released: '最近发行', recent: '最近收录', free: '免费游玩', offers: '特惠', genres: '按游戏类型浏览',
    trending: '热门', upcoming: '即将发行', collections: '游戏合集', news: '游戏动态', resources: '游戏资源',
    all: '查看全部', games: '游戏', empty: '暂无可展示的游戏。' },
}

export function GameOverview({ page, home }: { page: Page; home: Home }) {
  const { locale, region } = page
  const labels = copy[locale]
  const directory = gamePath('directory', locale, region)
  const games = { locale, region }
  const ads = page.state === 'ready' ? page.advertising ?? [] : []
  const showcase = page.state === 'ready' ? page.showcase ?? [] : []
  const all = (criteria: Criteria) => ({ label: labels.all, href: directory + criteriaQuery(criteria), internal: true })
  type CardProps = Parameters<typeof GameCard>[0]
  function lane(title: string, items: Game[], presentation: CardProps['presentation'], criteria: Criteria, compact = false) {
    if (!items.length) return null
    const id = 'overview-' + presentation
    return <section aria-labelledby={id}>
      <SectionHeader title={title} id={id} action={all(criteria)} variant={compact ? 'compact' : 'editorial'} />
      {compact ? <ol className={styles.gameRows}>{items.map((game, index) =>
        <li key={game.public_id}><GameCard {...games} game={game} shape="row" rank={presentation === 'trending' ? index + 1 : undefined} presentation={presentation} /></li>)}</ol>
        : <div className={styles.grid}>{items.map(game => <GameCard key={game.public_id} {...games} game={game} presentation={presentation} />)}</div>}
    </section>
  }

  return <div className={styles.layout}>
    <h1 className={styles.visuallyHidden}>{labels.games}</h1>
    <div className={styles.main}>
      <GameShowcase items={showcase} {...games} />
      {lane(labels.released, home.released, 'released', { phase: 'released', sort: 'release_desc' })}
      {lane(labels.recent, home.recent, 'added', {})}
      {lane(labels.free, home.free, 'free', { price: 'free' })}
      {lane(labels.offers, home.offers, 'offer', { price: 'discount' })}
      {home.genres.length > 0 && <section aria-labelledby="overview-genres">
        <SectionHeader id="overview-genres" title={labels.genres} action={all({})} />
        <div className={styles.genreGrid}>{home.genres.filter(x => x.count > 0).slice(0,8).map(genre =>
          <Link key={genre.code} to={directory} href={directory + criteriaQuery({ genre: genre.code })}>{genre.name}</Link>)}</div>
      </section>}
      {!home.recent.length && <p className={styles.status}>{labels.empty}</p>}
    </div>
    <aside className={styles.aside}>
      {lane(labels.trending, home.trending, 'trending', { sort: 'heat_7d' }, true)}
      <Placement items={ads} placement="games.overview.sidebar" format="compact" {...games} />
      {lane(labels.upcoming, home.upcoming, 'upcoming', { phase: 'upcoming', sort: 'upcoming_asc' }, true)}
      {home.collections.length > 0 && <section className={styles.collection} aria-labelledby="overview-collections">
        <SectionHeader id="overview-collections" title={labels.collections} variant="compact" as="h3"
          action={{ label: labels.all, internal: true, href: gamePath('collections', locale, region) }} />
        <ul className={styles.rows}>{home.collections.map(item => <li key={item.public_id}>
          <InternalLink variant="section" to={gamePath('members', locale, region, item)}>{displayCopy(item, locale).name}</InternalLink>
        </li>)}</ul>
      </section>}
      {home.news.length > 0 && <section aria-labelledby="overview-updates">
        <SectionHeader id="overview-updates" title={labels.news} variant="compact" as="h3" />
        <ul className={[styles.rows, styles.updates].join(' ')}>{home.news.map(item => {
          const path = entityPath('games', item.public_id, item.slug, locale, region)
          const href = item.article_id ? path + '?article=' + encodeURIComponent(item.article_id) + '#news' : item.url
          return <li key={item.public_id + ':' + item.gid}>
            <MediaFrame ratio="game" src={mediaURL(item.cover_url)} fallbackSrc={mediaURL(item.game_cover?.thumbnail_url)} alt="" loading="lazy" />
            <div><strong>{item.article_id ? <InternalLink variant="footer" to={href}>{item.title}</InternalLink>
              : <MainLink variant="footer" href={href} target="_blank" rel="noreferrer">{item.title}</MainLink>}</strong>
            <p><InternalLink variant="footer" to={path}>{displayCopy(item, locale).name}</InternalLink> · <time dateTime={item.published_at}>{utcDate(item.published_at, locale)}</time></p></div>
          </li>
        })}</ul>
      </section>}
      <section aria-labelledby="overview-resources">
        <SectionHeader id="overview-resources" title={labels.resources} variant="compact" as="h3" />
        <div className={styles.resources}>
          <MainLink variant="footer" externalIcon href="https://store.steampowered.com/" target="_blank" rel="noreferrer">Steam</MainLink>
          <MainLink variant="footer" externalIcon href="https://steamdb.info/" target="_blank" rel="noreferrer">SteamDB</MainLink>
          <MainLink variant="footer" externalIcon href="https://itch.io/games" target="_blank" rel="noreferrer">itch.io</MainLink>
          <MainLink variant="footer" externalIcon href="https://www.pcgamingwiki.com/" target="_blank" rel="noreferrer">PCGamingWiki</MainLink>
        </div>
      </section>
    </aside>
    <div className={styles.rankings}><SteamRankings {...games} /></div>
  </div>
}
