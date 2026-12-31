import { useEffect, useState } from 'react'
import { Link } from '@tanstack/react-router'
import { ArrowRightIcon } from '@phosphor-icons/react/dist/ssr/ArrowRight'
import { CaretRightIcon } from '@phosphor-icons/react/dist/ssr/CaretRight'
import { entityPath } from '../catalog/public-path'
import { criteriaQuery, displayCopy, gamePath, mediaURL, type Game } from '../games/data'
import type { Locale } from '../locale-path'
import { PaperPlaneTiltIcon } from '@phosphor-icons/react/dist/ssr/PaperPlaneTilt'
import { SquaresFourIcon } from '@phosphor-icons/react/dist/ssr/SquaresFour'
import { ButtonLink, InternalLink } from '../main/ui/actions'
import { HeatScore, Tag } from '../main/ui/data-display'
import { Popover } from '../main/ui/overlays'
import { SiteLogo } from '../navigation/cards'
import { SiteOperatingBadge } from '../navigation/site-operating'
import { directoryPath, type Card } from '../navigation/data'
import { FeaturedSites } from './discovery'
import { GameCard } from '../games/game-card'
import { GameUpdates, UpcomingGames } from '../games/discovery-lists'
import { GenreLinks } from '../games/genre-links'
import { SectionHeader } from '../main/ui/editorial'
import { MediaFrame } from '../main/ui/media-frame'
import type { HomepageContent } from './load'
import styles from './homepage.module.scss'

export const homeTitle = {
  en: 'GoFurry - Discover Furry Websites, Communities & Games',
  zh: 'GoFurry - 兽人网站导航、社区发现与游戏资讯',
}

const copy = {
  en: {
    daily: 'Daily Discovery', hint: 'A site to explore', random: 'Random Discovery',
    noDiscovery: 'No site to recommend today.', unavailable: 'Temporarily unavailable.',
    site: 'Site', game: 'Game', sites: 'Trending Sites', games: 'Trending Games', days: '7 days',
    featured: 'Featured Games', explore: 'Explore games', all: 'View all',
    released: 'Recently Released', offers: 'Special Offers', free: 'Free to Play',
  },
  zh: {
    daily: '每日发现', hint: '发现一个站点', random: '随机发现',
    noDiscovery: '今天暂无推荐站点。', unavailable: '暂时无法加载。',
    site: '网站', game: '游戏', sites: '热门网站', games: '热门游戏', days: '近 7 日',
    featured: '精选游戏', explore: '探索游戏', all: '查看全部',
    released: '最近发行', offers: '特惠', free: '免费游玩',
  },
}

type HomeContext = { locale: Locale }

export function Homepage({ page }: { page: HomepageContent & HomeContext }) {
  const { locale, editorial } = page
  const text = copy[locale]
  const games = editorial?.games
  const directory = gamePath('directory', locale)
  function grid(id: 'featured' | 'released' | 'offers' | 'free', items: Game[], href: string) {
    if (!items.length) return null
    return <section aria-labelledby={id + '-games'}>
      <SectionHeader id={id + '-games'} title={text[id]}
        action={{ label: id === 'featured' ? text.explore : text.all, internal: true, href }} />
      <div className={styles.grid}>
        {items.map((game, index) => <GameCard key={game.public_id} game={game} locale={locale}
          presentation={id === 'released' ? 'released' : undefined} priority={id === 'featured' && index < 2} />)}
      </div>
    </section>
  }

  return <section className={styles.layout} aria-labelledby="homepage-title">
    <h1 id="homepage-title" className={styles.accessible}>{homeTitle[locale]}</h1>
    <div className={styles.sites}>
      <div className={styles.lead}>
        <div className={styles.shortcuts}>
          <ButtonLink variant="ghost" href={locale === 'zh' ? '/zh/contribute' : '/contribute'}>
            <PaperPlaneTiltIcon size={19} aria-hidden />
            <span>{locale === 'zh' ? '投稿/反馈' : 'Submit / Feedback'}</span>
          </ButtonLink>
          <ButtonLink variant="ghost" href="/workspace/">
            <SquaresFourIcon size={20} aria-hidden />
            <span>{locale === 'zh' ? '工作台' : 'Workspace'}</span>
          </ButtonLink>
        </div>
        <DailyDiscovery site={editorial ? editorial.random[0] ?? null : undefined} date={page.date} locale={locale} />
        {editorial && (editorial.trending.length > 0 || editorial.games.trending.length > 0) &&
          <div className={styles.rankings}>
            <Ranking kind="sites" items={editorial.trending} locale={locale} />
            <Ranking kind="games" items={editorial.games.trending} locale={locale} />
          </div>}
        {!!editorial?.recent.length && <section className={styles.recent} aria-labelledby="homepage-recent">
          <h2 id="homepage-recent">{locale === 'zh' ? '最新收录' : 'Recently Added'}</h2>
          <ul role="list">{editorial.recent.slice(0, 6).map(item => <li key={item.kind + item.public_id}>
            <Link className={styles.row} to={entityPath(item.kind, item.public_id, item.slug, locale)} preload={false}>
              <Tag palette={item.kind === 'games' ? 'violet' : 'blue'}>
                {item.kind === 'games' ? text.game : text.site}
              </Tag>
              <span className={styles.name} lang={item.locale} title={item.name}>{item.name}</span>
            </Link>
          </li>)}</ul>
        </section>}
      </div>
      {editorial && <FeaturedSites sites={editorial.featured_sites} locale={locale} />}
    </div>
    {games ? <div className={styles.games}>
      {grid('featured', games.featured, gamePath('home', locale))}
      <GenreLinks genres={games.genres} locale={locale} />
      {grid('released', games.released, directory + criteriaQuery({ phase: 'released', sort: 'release_desc' }))}
      {grid('offers', games.offers, directory + criteriaQuery({ price: 'discount', sort: 'discount_desc' }))}
      {(games.upcoming.length > 0 || games.news.length > 0) && <div className={styles.activity}>
        <UpcomingGames items={games.upcoming} locale={locale} />
        <GameUpdates items={games.news} locale={locale} gameCover />
      </div>}
      {grid('free', games.free, directory + criteriaQuery({ price: 'free' }))}
    </div> : <p role="status">{text.unavailable}</p>}
  </section>
}

function Ranking({ kind, items, locale }: HomeContext & ({ kind: 'sites'; items: Card[] } | { kind: 'games'; items: Game[] })) {
  if (!items.length) return null
  const text = copy[locale]
  const directory = kind === 'sites' ? directoryPath(locale) : gamePath('directory', locale)
  return <section aria-labelledby={'trending-' + kind}>
    <div className={styles.contentHeader}>
      <h2 id={'trending-' + kind}>{text[kind]}</h2>
      <InternalLink variant="section" to={directory} search={{ sort: 'heat_7d' }}>{text.days}</InternalLink>
    </div>
    <ol role="list">{items.map(item => {
      const label = displayCopy(item, locale)
      return <li key={item.public_id}>
        <Link className={styles.row} to={entityPath(kind, item.public_id, item.slug, locale)} preload={false}>
          {'platforms' in item
            ? <div className={styles.cover}><MediaFrame ratio="game" src={mediaURL(item.cover?.thumbnail_url ?? item.cover?.full_url)} alt="" loading="lazy" /></div>
            : <SiteLogo className={styles.siteMark} name={label.name} locale={label.locale} src={item.logo_url} />}
          <span className={styles.name} lang={label.locale}>{label.name}</span>
          <HeatScore value={item.heat_score} locale={locale} />
        </Link>
      </li>
    })}</ol>
  </section>
}

function DailyDiscovery({ site, date, locale }: HomeContext & { site?: Card | null; date: number }) {
  const text = copy[locale]
  const [zone, setZone] = useState('UTC')
  useEffect(() => setZone(Intl.DateTimeFormat().resolvedOptions().timeZone), [])
  const language = locale === 'zh' ? 'zh-CN' : 'en'
  const format = (options: Intl.DateTimeFormatOptions) =>
    new Intl.DateTimeFormat(language, { ...options, timeZone: zone }).format(date)
  const day = new Intl.DateTimeFormat(language, { day: '2-digit', timeZone: zone })
    .formatToParts(date).find(part => part.type === 'day')?.value
  const isoDate = new Intl.DateTimeFormat('sv-SE', { dateStyle: 'short', timeZone: zone }).format(date)
  const label = site && displayCopy(site, locale)

  return <div className={styles.daily}>
    <Popover title={text.random} description={format({ dateStyle: 'full' })} width={300}
      trigger={<button type="button" className={styles.dailyButton}>
        <time dateTime={isoDate} className={styles.day} aria-hidden="true">
          <strong>{day}</strong><span>{format({ month: 'short' })}</span>
        </time>
        <span className={styles.dailyCopy}><strong>{text.daily}</strong><span>{text.hint}</span></span>
        <CaretRightIcon size={16} aria-hidden="true" />
      </button>}>
      {site && label ? <Link className={styles.discovery}
        to={entityPath('sites', site.public_id, site.slug, locale)} lang={label.locale}>
        <SiteLogo className={styles.siteMark} name={label.name} locale={label.locale} src={site.logo_url} />
        <div><span className={styles.discoveryName}>{label.name}</span>
          <SiteOperatingBadge status={site.operating_status} locale={locale} compact /></div>
        <ArrowRightIcon size={14} aria-hidden="true" />
      </Link> : <p className={styles.empty}>{site === null ? text.noDiscovery : text.unavailable}</p>}
    </Popover>
  </div>
}
