import { useEffect, useState } from 'react'
import { Link } from '@tanstack/react-router'
import { ArrowRightIcon } from '@phosphor-icons/react/dist/ssr/ArrowRight'
import { CaretRightIcon } from '@phosphor-icons/react/dist/ssr/CaretRight'
import { entityPath } from '../catalog/public-path'
import { displayCopy } from '../games/data'
import type { Locale, Region } from '../locale-path'
import { InternalLink } from '../main/ui/actions'
import { BannerCarousel } from '../main/ui/banner-carousel'
import { Tag } from '../main/ui/data-display'
import { Advertisement } from '../main/ui/linked-media'
import { Popover } from '../main/ui/overlays'
import { SiteLogo } from '../navigation/cards'
import { directoryPath, type Card } from '../navigation/data'
import { categories, copy as sitesCopy } from '../navigation/messages'
import { homepageAdvertisement } from './advertisements'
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
    sites: 'Site', games: 'Game',
  },
  zh: {
    home: '首页', daily: '每日发现', hint: '发现一个站点', random: '随机发现',
    noDiscovery: '今天暂无推荐站点。', trending: '热门', days: '近 7 日',
    latest: '最新收录', noLatest: '暂无新收录。', unavailable: '暂时无法加载。',
    sites: '网站', games: '游戏',
  },
}

type HomeContext = { locale: Locale; region: Region }

export function Homepage({ page }: { page: HomepageContent & HomeContext }) {
  const { locale, region, editorial } = page
  const text = copy[locale]
  return <>
    <section className={styles.lead} aria-labelledby="homepage-title">
      <h1 id="homepage-title" className={styles.accessible}>{text.home}</h1>
      <div className={styles.portraitAd}>
        <Advertisement {...homepageAdvertisement('portrait', locale, region)} format="portrait" locale={locale} />
      </div>
      <div className={styles.compactAd}>
        <Advertisement {...homepageAdvertisement('compact', locale, region)} format="compact" locale={locale} />
      </div>
      <div className={styles.feature}>
        <BannerCarousel className={styles.carousel} items={featuredBanners(locale, region)} locale={locale} />
      </div>
      <DailyDiscovery site={page.random} date={page.date} locale={locale} region={region} />
      <ContentBlock page={page} />
    </section>
    {editorial && <>
      <FeaturedDiscovery locale={locale} region={region} sites={editorial.featured_sites} games={editorial.featured_games} />
      <ExploreMore locale={locale} region={region} sites={editorial.explore_sites} games={editorial.explore_games} />
    </>}
    <HomepageGameActivity locale={locale} region={region} updates={page.updates} upcoming={page.upcoming} />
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
        to={entityPath('sites', site.public_id, site.slug, locale, region)} lang={label.locale}>
        <SiteLogo className={styles.siteMark} name={label.name} locale={label.locale} src={site.logo_url} />
        <span>{label.name}</span>
      </InternalLink> : <p className={styles.empty}>{site === null ? text.noDiscovery : text.unavailable}</p>}
    </Popover>
  </div>
}

function ContentBlock({ page }: { page: HomepageContent & HomeContext }) {
  const { locale, region, heat, trending, recent, recentUnavailable } = page
  const text = copy[locale]

  return <aside className={styles.content}>
    <section aria-labelledby="homepage-trending">
      <div className={styles.contentHeader}>
        <h2 id="homepage-trending">{text.trending}</h2>
        <Link className={styles.ranking} to={directoryPath(locale, region)} search={{ sort: 'heat_7d' }}
          aria-label={sitesCopy[locale].ranking}>
          {text.days}<ArrowRightIcon size={14} aria-hidden="true" />
        </Link>
      </div>
      {trending.length > 0 ? <ol className={styles.rows}>
        {trending.map(site => {
          const label = displayCopy(site, locale)
          const category = site.primary_category ? categories[site.primary_category][locale] : sitesCopy[locale].uncategorized
          return <li key={site.public_id} value={site.rank}>
            <Link className={styles.trendingRow} to={entityPath('sites', site.public_id, site.slug, locale, region)} preload={false}>
              <span className={styles.rank} aria-hidden="true">{site.rank}</span>
              <SiteLogo className={styles.siteMark} name={label.name} locale={label.locale} src={site.logo_url} />
              <span className={styles.siteDetails}><strong lang={label.locale}>{label.name}</strong><span>{category}</span></span>
            </Link>
          </li>
        })}
      </ol> : <p className={styles.empty}>{heat === 'ready' ? sitesCopy[locale].noTrend
        : heat === 'cold' ? sitesCopy[locale].heatWaiting : text.unavailable}</p>}
    </section>
    <section aria-labelledby="homepage-recent">
      <h2 id="homepage-recent">{text.latest}</h2>
      {recent.length > 0 ? <ul className={styles.rows}>
        {recent.map(({ kind, item }) => {
          const label = displayCopy(item, locale)
          return <li key={kind + item.public_id}>
            <Link className={styles.recentRow} to={entityPath(kind, item.public_id, item.slug, locale, region)} preload={false}>
              <Tag>{text[kind]}</Tag>
              <span lang={label.locale}>{label.name}</span>
            </Link>
          </li>
        })}
      </ul> : <p className={styles.empty}>{recentUnavailable ? text.unavailable : text.noLatest}</p>}
    </section>
  </aside>
}
