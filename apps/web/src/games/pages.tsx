import { Link, useLocation, useNavigate, useRouter } from '@tanstack/react-router'
import { GameControllerIcon } from '@phosphor-icons/react/dist/ssr/GameController'
import { ArrowRightIcon } from '@phosphor-icons/react/dist/ssr/ArrowRight'
import { MagnifyingGlassIcon } from '@phosphor-icons/react/dist/ssr/MagnifyingGlass'
import { useState, type ReactNode } from 'react'
import { InternalLink } from '../main/ui/actions'
import { HeatScore } from '../main/ui/data-display'
import { Skeleton } from '../main/ui/feedback'
import { localizedPath, type Locale } from '../locale-path'
import { usePreferences } from '../preferences'
import { criteriaQuery, displayCopy, gamePath, mediaURL, stores,
  type Collection, type Directory, type Game, type List, type Summary } from './data'
import type { Page } from './load'
import { text } from './messages'
import { GamesDirectory } from './directory'
import { GameOverview } from './overview'
import styles from './games.module.scss'

function dateLabel(raw: string, locale: Locale) {
  const date = new Date(raw.length === 10 ? raw + 'T00:00:00Z' : raw)
  if (Number.isNaN(date.valueOf())) return raw
  return new Intl.DateTimeFormat(locale === 'zh' ? 'zh-CN' : 'en', { dateStyle: 'medium', timeZone: 'UTC' }).format(date)
}

function gameHref(row: Pick<Summary, 'public_id' | 'slug'>, page: Page) {
  return localizedPath('/games/' + row.public_id + '/' + row.slug, page.locale, page.region)
}

function Cover({ game, eager }: { game: Game; eager: boolean }) {
  const src = mediaURL(game.cover?.thumbnail_url ?? game.cover?.full_url)
  const [failed, setFailed] = useState<string>()
  return <div className={styles.cover}>
    <GameControllerIcon size={36} aria-hidden="true" />
    {src && src !== failed && <img src={src} alt="" width={460} height={215}
      loading={eager ? 'eager' : 'lazy'} decoding="async" referrerPolicy="no-referrer" onError={() => setFailed(src)} />}
  </div>
}

function Card({ game, page }: { game: Game; page: Page }) {
  const m = text[page.locale]
  const localized = displayCopy(game, page.locale)
  const quote = game.price_summary
  const amounts = quote?.amounts
  const price = amounts && Number.isSafeInteger(amounts.final) && amounts.final >= 0 && ['CNY','USD','HKD'].includes(amounts.currency)
    ? new Intl.NumberFormat(page.locale === 'zh' ? 'zh-CN' : 'en', { style: 'currency', currency: amounts.currency }).format(amounts.final / 100)
    : quote?.state === 'free' ? m.free : undefined
  const release = game.release
  const platforms = [...new Set(game.platforms.filter(platform => !platform.delisted && !platform.demo).map(platform =>
    platform.channel_name || stores.includes(platform.platform_code as typeof stores[number]) && m[platform.platform_code as typeof stores[number]] || platform.platform_code))]
  return <article className={styles.card}>
    <Cover game={game} eager={false} />
    <div className={styles.cardBody}>
      <h3><Link to={gameHref(game, page)} lang={localized.locale}>{localized.name}</Link></h3>
      {localized.summary && <p className={styles.summary} lang={localized.locale}>{localized.summary}</p>}
      <ul className={styles.markers}>
        {platforms.map(label => <li key={label}>{label}</li>)}
        {game.editorial_tags.map(tag => <li key={tag.code}>{tag.name}</li>)}
      </ul>
      {game.systems.length > 0 && <p className={styles.metadata}>{game.systems.map(os => m[os]).join(' · ')}</p>}
      <p className={styles.metadata}>
        {release && <span>{m.steamRelease} · </span>}{m[game.release_state]}
        {release?.day ? <> · <time dateTime={release.day}>{dateLabel(release.day, page.locale)}</time></>
          : release?.text && release.precision !== 'tba' ? <> · <span lang={release.locale}>{release.text}</span></>
            : game.release_state === 'upcoming' ? <> · {m.tba}</> : null}
      </p>
      {game.first_published_at && <p className={styles.metadata}>
        {m.recent} · <time dateTime={game.first_published_at}>{dateLabel(game.first_published_at, page.locale)}</time>
      </p>}
      {game.heat_score !== undefined && <HeatScore value={game.heat_score} locale={page.locale} />}
      {game.free_distribution && !price && <p className={styles.quote}><strong>{m.free}</strong></p>}
      {price && quote && <p className={styles.quote}>
        <strong>{price}</strong> {amounts && amounts.discount_percent > 0 && amounts.final < amounts.initial ? '−' + amounts.discount_percent + '%' : ''}
        <small>Steam · {quote.store_country.toUpperCase()} · {m.quoteDate} <time dateTime={quote.confirmed_at}>{dateLabel(quote.confirmed_at, page.locale)}</time></small>
      </p>}
    </div>
  </article>
}

function CollectionTile({ item, page }: { item: Summary; page: Page }) {
  const localized = displayCopy(item, page.locale)
  return <article className={styles.collectionTile} lang={localized.locale}>
    <h3><Link to={gamePath('members', page.locale, page.region, item)}>{localized.name}<ArrowRightIcon size={18} aria-hidden="true" /></Link></h3>
    {localized.summary && <p>{localized.summary}</p>}
  </article>
}

function Lane({ heading, items, page }: { heading: string; items: Game[]; page: Page }) {
  if (!items.length) return null
  return <section className={styles.lane}><h2>{heading}</h2>
    <div className={styles.grid}>{items.map(game => <Card key={game.public_id} game={game} page={page} />)}</div></section>
}

function Pagination({ page, after }: { page: Page; after?: string }) {
  const current = useLocation({ select: location => location.pathname + location.searchStr })
  const m = text[page.locale]
  // A cursor belongs to the loaded filters. During route loading the URL
  // can already describe a different query while old data is still visible.
  if (current !== page.path + page.query || (!after && !page.criteria.after)) return null
  return <nav aria-label={m.directory} className={styles.pagination}>
    {page.criteria.after && <Link to={page.path} href={page.path + criteriaQuery({ ...page.criteria, after: undefined })}>{m.first}</Link>}
    {after && <Link rel="next" to={page.path} href={page.path + criteriaQuery({ ...page.criteria, after })}>{m.more}<ArrowRightIcon size={17} aria-hidden="true" /></Link>}
  </nav>
}

function CollectionsPage({ page, list }: { page: Page; list: List<Summary> }) {
  const navigate = useNavigate()
  const m = text[page.locale]
  return <>
    <section className={styles.pageHeading}><h1>{m.collections}</h1><p>{m.collectionsIntro}</p></section>
    <form action={page.path} className={styles.search} key={page.query} onSubmit={event => {
      event.preventDefault()
      const q = String(new FormData(event.currentTarget).get('q') ?? '').trim()
      void navigate({ href: page.path + criteriaQuery({ q, sort: page.criteria.sort }) })
    }}>
      <label className={styles.searchBox}>
        <MagnifyingGlassIcon size={21} aria-hidden="true" /><span className={styles.srOnly}>{m.searchCollections}</span>
        <input type="search" name="q" defaultValue={page.criteria.q} maxLength={100} placeholder={m.searchCollections} />
      </label>
      <button className={styles.primary}>{m.submit}</button>
    </form>
    <div className={styles.results}>
      {list.items.length > 0 ? <div className={styles.collectionGrid}>{list.items.map(item =>
        <CollectionTile key={item.public_id} item={item} page={page} />)}</div> : <p className={styles.empty}>{m.emptyCollections}</p>}
    </div>
    <Pagination page={page} after={list.after} />
  </>
}

function timelinePhase(game: Game) {
  return game.release?.day && game.release_state !== 'unknown' ? game.release_state : 'groupUnknown'
}

function CollectionPage({ page, collection }: { page: Page; collection: Collection }) {
  const m = text[page.locale]
  const heading = displayCopy(collection, page.locale)
  const items = collection.members.items
  const timeline = page.criteria.view === 'timeline'
  const groups = ['released','upcoming','groupUnknown'] as const
  const hasDates = items.some(item => timelinePhase(item) !== 'groupUnknown')
  return <>
    <section className={styles.pageHeading}>
      <InternalLink variant="footer" className={styles.inline} to={gamePath('collections', page.locale, page.region)}>{m.collections}</InternalLink>
      <h1 lang={heading.locale}>{heading.name}</h1>
      {heading.summary && <p lang={heading.locale}>{heading.summary}</p>}
      {heading.locale !== page.locale && <p className={styles.metadata}>{m.fallback}</p>}
    </section>
    {(timeline || hasDates || !!page.criteria.after || !!collection.members.after) && <nav className={styles.switcher} aria-label={m.collectionOrder}>
      <Link to={page.path} aria-current={!timeline ? 'page' : undefined}>{m.editorial}</Link>
      <Link to={page.path} href={page.path + '?view=timeline'} aria-current={timeline ? 'page' : undefined}>{m.timeline}</Link>
    </nav>}
    {!items.length ? <p className={styles.empty}>{m.emptyMembers}</p> : timeline
      ? groups.map(group => <Lane key={group} heading={m[group]} items={items.filter(game => timelinePhase(game) === group)} page={page} />)
      : <div className={styles.grid}>{items.map(game => <Card key={game.public_id} game={game} page={page} />)}</div>}
    <Pagination page={page} after={collection.members.after} />
  </>
}

export function GameChannelPage({ page }: { page: Page }) {
  const m = text[page.locale]
  const router = useRouter()
  const { contentPreference } = usePreferences()
  let body: ReactNode
  if (page.state !== 'ready') body = <section className={styles.pageHeading}>
    <h1>{page.state === 'invalid' ? m.invalid : m.unavailable}</h1>
    {page.state === 'invalid'
      ? <InternalLink variant="section" className={styles.inline} to={page.path}>{m.reset}</InternalLink>
      : <button className={styles.inline} onClick={() => void router.invalidate()}>{m.retry}<ArrowRightIcon size={18} aria-hidden="true" /></button>}
  </section>
  else if ((page.kind === 'collections' || page.kind === 'members') && page.contentMode !== contentPreference)
    body = <Skeleton style={{ inlineSize: '100%', blockSize: 96 }} />
  else if ('trending' in page.data) body = <GameOverview page={page} home={page.data} />
  else if ('members' in page.data) body = <CollectionPage page={page} collection={page.data} />
  else if (page.kind === 'directory') body = <GamesDirectory page={page} data={page.data as Directory} />
  else body = <CollectionsPage page={page} list={page.data} />
  return <div className={styles.content}>{body}</div>
}

export function MissingGamePage() {
  return <section className={styles.missing}><h1>404</h1><p lang="zh">找不到此游戏频道页面。</p><p lang="en">This games page was not found.</p></section>
}
