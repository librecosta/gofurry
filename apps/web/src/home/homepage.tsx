import { useEffect, useState } from 'react'
import { Link } from '@tanstack/react-router'
import { ArrowRightIcon } from '@phosphor-icons/react/dist/ssr/ArrowRight'
import { CaretDownIcon } from '@phosphor-icons/react/dist/ssr/CaretDown'
import { CaretRightIcon } from '@phosphor-icons/react/dist/ssr/CaretRight'
import { entityPath } from '../catalog/public-path'
import { displayCopy, gamePath } from '../games/data'
import type { Locale, Region } from '../locale-path'
import { InternalLink } from '../main/ui/actions'
import { BannerCarousel } from '../main/ui/banner-carousel'
import type { CategoricalPalette } from '../main/ui/categorical-colors'
import { HeatScore, Tag } from '../main/ui/data-display'
import { Placement, promotedBanner } from '../advertising/placement'
import { useAdDelivery } from '../advertising/delivery'
import { Popover } from '../main/ui/overlays'
import { SiteLogo } from '../navigation/cards'
import { SiteOperatingBadge } from '../navigation/site-operating'
import { directoryPath, type Card } from '../navigation/data'
import { copy as sitesCopy } from '../navigation/messages'
import { ExploreMore, FeaturedDiscovery } from './discovery'
import { featuredBanners } from './featured-banners'
import { HomepageGameActivity } from './game-activity'
import type { HomepageContent } from './load'
import styles from './homepage.module.scss'

const copy = {
  en: {
    home: 'Home', daily: 'Daily Discovery', hint: 'A site to explore', random: 'Random Discovery',
    noDiscovery: 'No site to recommend today.', trending: 'Trending', days: '7 days',
    latest: 'What’s New', noLatest: 'No recent additions.', unavailable: 'Temporarily unavailable.',
    sites: 'Site', games: 'Game', more: 'More', latestSites: 'Latest sites', latestGames: 'Latest games',
  },
  zh: {
    home: '首页', daily: '每日发现', hint: '发现一个站点', random: '随机发现',
    noDiscovery: '今天暂无推荐站点。', trending: '热门', days: '近 7 日',
    latest: '最新收录', noLatest: '暂无新收录。', unavailable: '暂时无法加载。',
    sites: '网站', games: '游戏', more: '更多', latestSites: '最新网站', latestGames: '最新游戏',
  },
}

type HomeContext = { locale: Locale; region: Region }

export function Homepage({ page }: { page: HomepageContent & HomeContext }) {
  const { locale, region, editorial } = page
  const text = copy[locale]
  const ads = useAdDelivery(locale, 'home.lead,home.banner')
  const paidBanner = promotedBanner(ads.find(item => item.placement === 'home.banner'), locale, region)
  const banners = featuredBanners(locale, region)
  return <>
    <section className={styles.lead} aria-labelledby="homepage-title">
      <h1 id="homepage-title" className={styles.accessible}>{text.home}</h1>
      <div className={styles.portraitAd}>
        <Placement items={ads} placement="home.lead" format="portrait" locale={locale} region={region} />
      </div>
      <div className={styles.compactAd}>
        <Placement items={ads} placement="home.lead" format="compact" locale={locale} region={region} />
      </div>
      <div className={styles.feature}>
        <BannerCarousel className={styles.carousel} items={paidBanner ? [...banners, { ...paidBanner, fallback: banners[0] }] : banners} locale={locale} />
      </div>
      <DailyDiscovery site={page.random} date={page.date} locale={locale} region={region} />
      <ContentBlock page={page} />
    </section>
    {editorial && <>
      <FeaturedDiscovery locale={locale} region={region} sites={editorial.featured_sites} games={editorial.featured_games} />
      <ExploreMore locale={locale} region={region} sites={editorial.explore_sites} games={editorial.explore_games} />
    </>}
    <HomepageGameActivity trending={page.gameTrending} locale={locale} region={region} updates={page.updates} upcoming={page.upcoming} />
  </>
}

function DailyDiscovery({ site, date, locale, region }: HomeContext & { site?: Card | null; date: number }) {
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
      {site && label ? <InternalLink variant="section" className={styles.discovery}
        to={entityPath('sites', site.public_id, site.slug, locale, region)} lang={label.locale}
        leadingIcon={<SiteLogo className={styles.siteMark} name={label.name} locale={label.locale} src={site.logo_url} />}>
        <span className={styles.discoveryName}>{label.name}</span>
        <SiteOperatingBadge status={site.operating_status} locale={locale} compact />
      </InternalLink> : <p className={styles.empty}>{site === null ? text.noDiscovery : text.unavailable}</p>}
    </Popover>
  </div>
}

const recentPalettes = { sites: 'blue', games: 'violet' } satisfies Record<HomepageContent['recent'][number]['kind'], CategoricalPalette>

function ContentBlock({ page }: { page: HomepageContent & HomeContext }) {
  const { locale, region, heat, trending, recent, recentUnavailable } = page
  const text = copy[locale]

  return <aside className={styles.content}>
    <section aria-labelledby="homepage-trending">
      <div className={styles.contentHeader}>
        <h2 id="homepage-trending">{text.trending}</h2>
        <Link className={styles.contentAction} to={directoryPath(locale, region)} search={{ sort: 'heat_7d' }}
          aria-label={sitesCopy[locale].ranking}>
          {text.days}<ArrowRightIcon size={14} aria-hidden="true" />
        </Link>
      </div>
      {trending.length > 0 ? <ol role="list" className={styles.trendingList}>
        {trending.map(site => {
          const label = displayCopy(site, locale)
          return <li key={site.public_id} value={site.rank}>
            <Link className={styles.trendingSite} to={entityPath('sites', site.public_id, site.slug, locale, region)} preload={false}>
              <SiteLogo className={styles.trendingLogo} name={label.name} locale={label.locale} src={site.logo_url} />
              <span className={styles.siteName} lang={label.locale}>{label.name}</span>
              <SiteOperatingBadge status={site.operating_status} locale={locale} compact />
              <HeatScore value={site.heat_score} locale={locale} />
            </Link>
          </li>
        })}
      </ol> : <p className={styles.empty}>{heat === 'ready' ? sitesCopy[locale].noTrend
        : heat === 'cold' ? sitesCopy[locale].heatWaiting : text.unavailable}</p>}
    </section>
    <section aria-labelledby="homepage-recent">
      <div className={styles.contentHeader}>
        <h2 id="homepage-recent">{text.latest}</h2>
        <Popover title={text.latest} align="end" width={176}
          trigger={<button type="button" className={styles.contentAction}>
            {text.more}<CaretDownIcon size={14} aria-hidden="true" />
          </button>}>
          <div className={styles.recentLinks}>
            <InternalLink variant="section" to={directoryPath(locale, region)} search={{ sort: 'published_desc' }}>{text.latestSites}</InternalLink>
            <InternalLink variant="section" to={gamePath('directory', locale, region)}>{text.latestGames}</InternalLink>
          </div>
        </Popover>
      </div>
      {recent.length > 0 ? <ul role="list" className={styles.recentList}>
        {recent.map(({ kind, public_id, slug, name, language, context, tag, operatingStatus }) => (
          <li key={kind + public_id}>
            <Link className={styles.recentRow} to={entityPath(kind, public_id, slug, locale, region)} preload={false}>
              <Tag palette={recentPalettes[kind]}>{text[kind]}</Tag>
              <span className={styles.recentName} lang={language}>{name}</span>
              {(context || tag || operatingStatus) && <span className={styles.recentContext}>
                <SiteOperatingBadge status={operatingStatus} locale={locale} compact />
                {context && <span className={styles.contextPrimary}>{context}</span>}
                {tag && <span className={styles.contextTag}>{context && <span aria-hidden="true">· </span>}{tag}</span>}
              </span>}
            </Link>
          </li>
        ))}
      </ul> : <p className={styles.empty}>{recentUnavailable ? text.unavailable : text.noLatest}</p>}
    </section>
  </aside>
}
