import { Link } from '@tanstack/react-router'
import { useEffect, useState } from 'react'
import { AnimatePresence, motion, useReducedMotion } from 'motion/react'
import { entityPath } from '../catalog/public-path'
import { Placement } from '../advertising/placement'
import { adClick, useAdExposure, type Delivery } from '../advertising/delivery'
import { SectionHeader } from '../main/ui/editorial'
import { MediaFrame } from '../main/ui/media-frame'
import { criteriaQuery, displayCopy, gamePath, mediaURL, type Criteria, type Game, type Home } from './data'
import { GameCard, GameCardValue, GameGenres } from './game-card'
import { utcDate } from './profile-data'
import { SteamRankings } from './overview-rankings'
import type { Page } from './load'
import styles from './overview.module.scss'

const copy = {
  en: { showcase: 'Game Showcase', view: 'View game', learn: 'Learn more', slide: 'Showcase item', pause: 'Pause rotation', play: 'Resume rotation',
    released: 'Recently Released', recent: 'Recently Added', free: 'Free to Play', offers: 'Special Offers', genres: 'Browse by Genre',
    trending: 'Trending', upcoming: 'Coming Soon', collections: 'Collections', news: 'Game Updates', resources: 'Game Resources',
    all: 'View all', games: 'Games', empty: 'No games are available yet.', sponsored: 'Sponsored' },
  zh: { showcase: '游戏推荐', view: '查看游戏', learn: '了解更多', slide: '推荐位', pause: '暂停轮播', play: '继续轮播',
    released: '最近发行', recent: '最近收录', free: '免费游玩', offers: '特惠', genres: '按游戏类型浏览',
    trending: '热门', upcoming: '即将发行', collections: '游戏合集', news: '游戏动态', resources: '游戏资源',
    all: '查看全部', games: '游戏', empty: '暂无可展示的游戏。', sponsored: '赞助推广' },
}

type Slide = { game?: Game; sponsored?: boolean; title?: string; summary?: string; artwork?: string; still?: string; target?: string; delivery?: Delivery }
type Position = Home['featured'][number]

function showcaseImage(game?: Game) {
  return mediaURL(game?.background?.full_url) ?? mediaURL(game?.background?.thumbnail_url) ??
    mediaURL(game?.cover?.full_url) ?? mediaURL(game?.cover?.thumbnail_url)
}

const slideKey = (slide: Slide) => slide.game?.public_id ?? slide.delivery?.creative_id

function composeShowcase(manual: Position[], automatic: Position[], sponsor?: Slide): Slide[] {
  const positioned: (Slide | undefined)[] = Array(4).fill(undefined)
  const seen = new Set<string>()
  function place(slide: Slide, requested?: number) {
    const key = slideKey(slide)
    if (!key || seen.has(key) || (!slide.artwork && !showcaseImage(slide.game))) return false
    const index = requested !== undefined && requested >= 0 && !positioned[requested] ? requested : positioned.indexOf(undefined)
    if (index < 0) return false
    positioned[index] = slide
    seen.add(key)
    return true
  }
  const picks = manual.filter(item => showcaseImage(item.game) && item.game.public_id !== sponsor?.game?.public_id)
  if (sponsor) {
    for (const entry of picks.slice(0,1)) place(entry, entry.slot ? Number(entry.slot) - 1 : undefined)
    place(sponsor, [2,3,1,0].find(position => !positioned[position]))
  } else for (const entry of picks.slice(0,2)) place(entry, entry.slot ? Number(entry.slot) - 1 : undefined)
  const lanes = ['released','upcoming','trending'].map(source => automatic.filter(item => item.slot === source))
  for (let i = 0; i < 4; i++) {
    for (const lane of lanes) if (lane[i]) place(lane[i])
  }
  return positioned.filter((slide): slide is Slide => Boolean(slide))
}

function Showcase({ page, items }: { page: Page; items: Slide[] }) {
  const [index, setIndex] = useState(0)
  const [element, setElement] = useState<HTMLElement | null>(null)
  const [hover, setHover] = useState(false)
  const [loaded, setLoaded] = useState<string>()
  const [paused, setPaused] = useState(false)
  const reduced = useReducedMotion()
  const [stillPreferred, setStillPreferred] = useState(false)
  useEffect(() => setStillPreferred(Boolean(reduced)), [reduced])
  useEffect(() => {
    if (items.length < 2 || paused || hover || reduced) return
    let timer: number
    function schedule() {
      window.clearInterval(timer)
      if (!document.hidden) timer = window.setInterval(() => setIndex(i => (i + 1) % items.length), 8000)
    }
    schedule()
    document.addEventListener('visibilitychange', schedule)
    return () => {
      window.clearInterval(timer)
      document.removeEventListener('visibilitychange', schedule)
    }
  }, [items.length, paused, hover, reduced])
  const active = items[index % items.length]
  const artwork = (stillPreferred && active?.still) || active?.artwork || (active && showcaseImage(active.game))
  useAdExposure(active?.delivery, element, Boolean(artwork && artwork === loaded))
  if (!active) return null
  const { locale, region } = page
  const labels = copy[locale]
  const game = active.game
  const name = game && displayCopy(game, locale)
  const href = game && entityPath('games', game.public_id, game.slug, locale, region)

  return <section ref={setElement} className={styles.carousel} aria-label={labels.showcase} onMouseEnter={() => setHover(true)} onMouseLeave={() => setHover(false)}>
    <AnimatePresence initial={false}>
      <motion.div key={slideKey(active) + (active.sponsored ? ':sponsored' : '')} className={styles.slide}
        initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: reduced ? 0 : .42 }}>
        <MediaFrame ratio="game" src={artwork} alt="" fetchPriority="high" onImageReady={setLoaded} />
        <div className={styles.slideCopy}>
          {active.sponsored && <span className={styles.sponsored}>{labels.sponsored}</span>}
          <h2 lang={active.title ? locale : name?.locale}>{active.title || name?.name}</h2>
          {game && <GameGenres game={game} />}
          {(active.summary || name?.summary) && <p lang={active.summary ? locale : name?.locale}>{active.summary || name?.summary}</p>}
          {game && <GameCardValue game={game} locale={locale} presentation={game.release_state === 'upcoming' ? 'upcoming'
            : game.release_state === 'released' && !game.price_summary && !game.free_distribution ? 'released' : undefined} />}
          {active.target ? <a href={active.target} rel="sponsored" onClick={event => adClick(active.delivery,event.button)} onAuxClick={event => adClick(active.delivery,event.button)}>{game ? labels.view : labels.learn}</a>
            : href && <Link to={href} onClick={event => adClick(active.delivery,event.button)} onAuxClick={event => adClick(active.delivery,event.button)}>{labels.view}</Link>}
        </div>
      </motion.div>
    </AnimatePresence>
    {items.length > 1 && <div className={styles.carouselControls}>
      {items.map((slide, i) => <button type="button" key={slideKey(slide)} aria-label={labels.slide + ' ' + (i + 1)} aria-pressed={index % items.length === i}
        onClick={() => setIndex(i)}>{i + 1}</button>)}
      <button type="button" className={styles.rotation} aria-label={paused ? labels.play : labels.pause} onClick={() => setPaused(v => !v)}>{paused ? '▶' : 'Ⅱ'}</button>
    </div>}
  </section>
}

export function GameOverview({ page, home }: { page: Page; home: Home }) {
  const { locale, region } = page
  const labels = copy[locale]
  const directory = gamePath('directory', locale, region)
  const games = { locale, region }
  const ads = page.state === 'ready' ? page.advertising ?? [] : []
  const promotion = ads.find(item => item.placement === 'games.overview.showcase')
  const sponsor = promotion && { game: promotion.game, sponsored: true, title: promotion.title,
    summary: promotion.summary, artwork: promotion.image, still: promotion.still, target: promotion.target, delivery: promotion }
  const all = (criteria: Criteria) => ({ label: labels.all, href: directory + criteriaQuery(criteria), internal: true })
  type CardProps = Parameters<typeof GameCard>[0]
  function lane(title: string, items: Game[], presentation: CardProps['presentation'], criteria: Criteria, compact = false) {
    if (!items.length) return null
    const id = 'overview-' + presentation
    return <section aria-labelledby={id}>
      <SectionHeader title={title} id={id} action={all(criteria)} variant={compact ? 'compact' : 'editorial'} />
      {compact ? <ol className={styles.rows}>{items.map((game, index) =>
        <li key={game.public_id}><GameCard {...games} game={game} shape="row" rank={presentation === 'trending' ? index + 1 : undefined} presentation={presentation} /></li>)}</ol>
        : <div className={styles.grid}>{items.map(game => <GameCard key={game.public_id} {...games} game={game} presentation={presentation} />)}</div>}
    </section>
  }

  return <div className={styles.layout}>
    <h1 className={styles.visuallyHidden}>{labels.games}</h1>
    <div className={styles.main}>
      <Showcase page={page} items={composeShowcase(home.featured, home.automatic, sponsor)} />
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
      <SteamRankings {...games} />
    </div>
    <aside className={styles.aside}>
      {lane(labels.trending, home.trending, 'trending', { sort: 'heat_7d' }, true)}
      <div>
        <div className={styles.adWide}><Placement items={ads} placement="games.overview.sidebar" format="portrait" {...games} /></div>
        <div className={styles.adNarrow}><Placement items={ads} placement="games.overview.sidebar" format="compact" {...games} /></div>
      </div>
      {lane(labels.upcoming, home.upcoming, 'upcoming', { phase: 'upcoming', sort: 'upcoming_asc' }, true)}
      {home.collections.length > 0 && <section className={styles.collection} aria-labelledby="overview-collections">
        <SectionHeader id="overview-collections" title={labels.collections} variant="compact" as="h3"
          action={{ label: labels.all, internal: true, href: gamePath('collections', locale, region) }} />
        <ul className={styles.rows}>{home.collections.map(item => <li key={item.public_id}>
          <Link to={gamePath('members', locale, region, item)}>{displayCopy(item, locale).name}</Link>
        </li>)}</ul>
      </section>}
      {home.news.length > 0 && <section aria-labelledby="overview-updates">
        <SectionHeader id="overview-updates" title={labels.news} variant="compact" as="h3" />
        <ul className={[styles.rows, styles.updates].join(' ')}>{home.news.map(item => {
          const path = entityPath('games', item.public_id, item.slug, locale, region)
          const href = item.article_id ? path + '?article=' + encodeURIComponent(item.article_id) + '#news' : item.url
          return <li key={item.public_id + ':' + item.gid}>
            <MediaFrame ratio="game" src={mediaURL(item.cover_url)} fallbackSrc={mediaURL(item.game_cover?.thumbnail_url)} alt="" loading="lazy" />
            <div><strong>{item.article_id ? <Link to={path} href={href}>{item.title}</Link>
              : <a href={href} target="_blank" rel="noreferrer">{item.title}</a>}</strong>
            <p><Link to={path}>{displayCopy(item, locale).name}</Link> · <time dateTime={item.published_at}>{utcDate(item.published_at, locale)}</time></p></div>
          </li>
        })}</ul>
      </section>}
      <section aria-labelledby="overview-resources">
        <SectionHeader id="overview-resources" title={labels.resources} variant="compact" as="h3" />
        <div className={styles.resources}>
          <a href="https://store.steampowered.com/" target="_blank" rel="noreferrer">Steam</a>
          <a href="https://steamdb.info/" target="_blank" rel="noreferrer">SteamDB</a>
          <a href="https://itch.io/games" target="_blank" rel="noreferrer">itch.io</a>
          <a href="https://www.pcgamingwiki.com/" target="_blank" rel="noreferrer">PCGamingWiki</a>
        </div>
      </section>
    </aside>
  </div>
}
