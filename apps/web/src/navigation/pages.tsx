import { Link, useNavigate, useRouter } from '@tanstack/react-router'
import { MagnifyingGlassIcon } from '@phosphor-icons/react/dist/ssr/MagnifyingGlass'
import { ArrowRightIcon } from '@phosphor-icons/react/dist/ssr/ArrowRight'
import { ChatsCircleIcon } from '@phosphor-icons/react/dist/ssr/ChatsCircle'
import { ImageIcon } from '@phosphor-icons/react/dist/ssr/Image'
import { BookOpenIcon } from '@phosphor-icons/react/dist/ssr/BookOpen'
import { ToolboxIcon } from '@phosphor-icons/react/dist/ssr/Toolbox'
import { StorefrontIcon } from '@phosphor-icons/react/dist/ssr/Storefront'
import { NewspaperIcon } from '@phosphor-icons/react/dist/ssr/Newspaper'
import { GameControllerIcon } from '@phosphor-icons/react/dist/ssr/GameController'
import { CalendarDotsIcon } from '@phosphor-icons/react/dist/ssr/CalendarDots'
import type { Locale, Region } from '../locale-path'
import { categoryCodes } from './contracts'
import { directoryHref, emptyCriteria, normalizeKeyword, type Criteria, type Home } from './data'
import { FeaturedCard, SiteCard, TrendingRow, type CardContext } from './cards'
import { categories, copy } from './messages'
import type { Page } from './load'
import styles from './sites.module.scss'

const icons = { community: ChatsCircleIcon, gallery: ImageIcon, literature: BookOpenIcon, resources: ToolboxIcon,
  marketplace: StorefrontIcon, knowledge: NewspaperIcon, gaming: GameControllerIcon, events: CalendarDotsIcon }

export function SitesFailure({ page }: { page: Page }) {
  const m = copy[page.locale]
  const router = useRouter()
  return <section className={styles.message}>
    <h1>{page.state === 'invalid' ? m.invalid : m.unavailable}</h1>
    {page.state === 'invalid'
      ? <Link className={styles.action} to={page.path}>{m.reset}</Link>
      : <button className={styles.action} onClick={() => void router.invalidate()}>{m.retry}</button>}
  </section>
}

export function HomePage({ page, home }: { page: Page; home: Home }) {
  const { locale, region } = page
  const m = copy[locale]
  const ctx: CardContext = { locale, region, interactions: home.interactions, tags: home.tag_registry }
  const dir = directoryHref(locale, region)
  const to = (criteria: Partial<Criteria>) => directoryHref(locale, region, { ...emptyCriteria, ...criteria })
  const secondary = [home.featured.secondary_1, home.featured.secondary_2].filter(item => item !== null)
  return <div className={styles.content}>
    <section className={styles.intro}>
      <div><h1>{m.homeTitle}</h1><p>{m.intro}</p></div>
      <div className={styles.introActions}>
        <HomeSearch locale={locale} region={region} />
        <Link to={dir} className={styles.textAction}>{m.browse}<ArrowRightIcon size={17} aria-hidden="true" /></Link>
      </div>
    </section>
    {(home.featured.primary || secondary.length > 0) && <section aria-labelledby="sites-featured">
      <h2 id="sites-featured">{m.editorial}</h2>
      <div className={`${styles.features} ${home.featured.primary && secondary.length ? styles.splitFeatures : ''}`}>
        {home.featured.primary && <FeaturedCard site={home.featured.primary} ctx={ctx} primary />}
        {secondary.length > 0 && <div className={`${styles.featureSecondary} ${!home.featured.primary ? styles.standalone : ''}`}>
          {secondary.map(site => <FeaturedCard key={site.public_id} site={site} ctx={ctx} />)}
        </div>}
      </div>
    </section>}
    <div className={styles.channelColumns}>
      <section aria-labelledby="sites-recent"><h2 id="sites-recent">{m.recent}</h2>
        {home.recent.length ? <div className={styles.recentGrid}>{home.recent.map(site => <SiteCard key={site.public_id} site={site} ctx={ctx} recent />)}</div>
          : <p className={styles.emptySlice}>{m.noRecent}</p>}
      </section>
      <section aria-labelledby="sites-trending" className={styles.trending}>
        <h2 id="sites-trending">{m.trending}</h2>
        {home.heat.status !== 'ready' ? <p className={styles.emptySlice}>{m.heatWaiting}</p> : home.trending.length
          ? <ol className={styles.rankList}>{home.trending.map(site => <TrendingRow key={site.public_id} site={site} ctx={ctx} />)}</ol>
          : <p className={styles.emptySlice}>{m.noTrend}</p>}
        <Link className={styles.textAction} to={dir} href={to({ sort: 'heat_7d' })}>{m.ranking}<ArrowRightIcon size={15} aria-hidden="true" /></Link>
      </section>
    </div>
    <section aria-labelledby="sites-topics">
      <h2 id="sites-topics">{m.topics}</h2>
      <ul className={styles.topicGrid}>{categoryCodes.map(code => {
        const item = categories[code], Icon = icons[code]
        const count = home.categories.find(term => term.code === code)?.count ?? 0
        return <li key={code}><Link to={dir} href={to({ category: [code] })}>
          <Icon size={23} aria-hidden="true" /><span><strong>{item[locale]}</strong><span>{item[locale === 'zh' ? 'zhCaption' : 'enCaption']}</span></span>
          <small aria-label={m.results(count)}>{count}</small>
        </Link></li>
      })}</ul>
    </section>
    {home.random && <section aria-labelledby="sites-random" className={styles.random}>
      <div><h2 id="sites-random">{m.random}</h2><Link className={styles.textAction} to={dir}>{m.browse}<ArrowRightIcon size={17} aria-hidden="true" /></Link></div>
      <SiteCard site={home.random} ctx={ctx} />
    </section>}
  </div>
}

function HomeSearch({ locale, region }: { locale: Locale; region: Region }) {
  const m = copy[locale]
  const navigate = useNavigate()
  return <form className={styles.search} action={directoryHref(locale, region)} role="search" onSubmit={event => {
    event.preventDefault()
    const q = normalizeKeyword(String(new FormData(event.currentTarget).get('q') ?? ''))
    void navigate({ href: directoryHref(locale, region, { ...emptyCriteria, q }) })
  }}>
    <MagnifyingGlassIcon size={21} aria-hidden="true" />
    <input name="q" type="search" aria-label={m.search} placeholder={m.placeholder} autoComplete="off" />
    <button className={styles.action} type="submit">{m.search}</button>
  </form>
}
