import { lazy, Suspense, useMemo, useState } from 'react'
import { Link } from '@tanstack/react-router'
import { ArrowLeftIcon } from '@phosphor-icons/react/dist/ssr/ArrowLeft'
import { ArrowUpRightIcon } from '@phosphor-icons/react/dist/ssr/ArrowUpRight'
import { GameControllerIcon } from '@phosphor-icons/react/dist/ssr/GameController'
import { entityPath } from '../catalog/public-path'
import type { Locale } from '../locale-path'
import { gameOutbound, InteractionDwell } from '../navigation/site-interactions'
import { siteLanguageName } from '../navigation/site-language'
import { SiteOfficialLinks } from '../catalog/site-information'
import { criteriaQuery, gamePath, stores } from './data'
import { text } from './messages'
import { marketLabel, profileCopy } from './profile-copy'
import { money, newsArticleID, profileMediaURL, sourceURL, storyURL, utcDate, type GameSource, type Profile, type PublicGameGallery, type StoreDetails, type Story } from './profile-data'
import { selectPublishedGallery } from './published-media'
import { readGameExtra, readGameGallery, type ProfilePage } from './profile-load'
import styles from './profile.module.scss'
import { NewsArticleView } from './profile-news-article'
import { ProfileRichDetails, SystemRequirements } from './profile-rich-details'
import { SteamProfileFacts } from './profile-steam-facts'

const Gallery = lazy(() => import('./profile-published-gallery'))
const Insights = lazy(() => import('./profile-insights'))
const idOf = (source: GameSource) => source.platform_code + '/' + source.external_key

function platform(source: GameSource, locale: Locale) {
  const code = stores.find(value => value === source.platform_code)
  return source.channel_name || (code ? text[locale][code] : source.platform_code)
}

function Cover({ url, hero }: { url?: string; hero?: boolean }) {
  const [failed, setFailed] = useState<string>()
  const safe = url !== failed ? profileMediaURL(url) : undefined
  return <div className={styles.cover} data-hero-cover={hero || undefined}
    data-published-cover={!!safe || undefined}>
    <GameControllerIcon size={42} aria-hidden="true" />
    {safe && <img src={safe} alt="" width={460} height={215} loading={hero ? 'eager' : 'lazy'}
      decoding="async" referrerPolicy="no-referrer" onError={() => setFailed(safe)} />}
  </div>
}

function StoreRail({ sources, locale, primary, id }: { sources: GameSource[]; locale: Locale; primary?: GameSource; id: string }) {
  const m = profileCopy[locale]
  return <aside id="stores" className={styles.rail} aria-labelledby="official-stores">
    <h2 id="official-stores">{m.stores}</h2>
    {sources.map(source => {
      const href = sourceURL(source)
      return <section className={styles.store} key={idOf(source)}>
        <h3>{platform(source, locale)} {source.platform_code === 'steam' && <small>· {source.external_key}</small>}</h3>
        {!source.active && <p className={styles.muted}>{m.historical}</p>}
        {source.delisted && <p className={styles.muted}>{locale === 'zh' ? '已停止销售' : 'Delisted'}</p>}
        {source.demo && <p className={styles.muted}>{locale === 'zh' ? '试玩入口' : 'Demo'}</p>}
        {source.free_distribution && !source.delisted && <p className={styles.muted}>{m.free}</p>}
        {source.quotes.map(q => <div key={q.store_country} className={styles.offer}>
          <span>{marketLabel[locale][q.store_country]} · {q.currency}</span>
          <strong>{q.state === 'free' ? m.free : q.amounts && money(q.amounts.final, q.currency, locale)}
            {q.state === 'zero_price' && <small> · {m.zeroPrice}</small>}</strong>
          {q.amounts && q.amounts.discount_percent > 0 && q.amounts.initial > q.amounts.final &&
            <span><s>{money(q.amounts.initial, q.currency, locale)}</s> · −{q.amounts.discount_percent}%</span>}
          <small>{m.observed} <time dateTime={q.observed_at}>{utcDate(q.observed_at, locale, true)}</time></small>
          {q.confirmed_at !== q.observed_at && <small>{m.confirmed} <time dateTime={q.confirmed_at}>{utcDate(q.confirmed_at, locale, true)}</time></small>}
        </div>)}
        {source.platform_code === 'steam' && !source.quotes.length && <p className={styles.muted}>{m.noQuote}</p>}
        {source.players && <p className={styles.players}><strong>{new Intl.NumberFormat(locale).format(source.players.count)}</strong> {m.players}
          <small><time dateTime={source.players.observed_at}>{utcDate(source.players.observed_at, locale, true)}</time></small></p>}
        {href && source !== primary ? <a className={styles.storeLink} href={href} target="_blank" rel="noopener noreferrer" referrerPolicy="no-referrer"
          onClick={event => gameOutbound(id, source.interaction_key, event)}
          onAuxClick={event => gameOutbound(id, source.interaction_key, event)}>
          {m.visit} {platform(source, locale)} <ArrowUpRightIcon size={16} aria-hidden="true" /></a>
          : !href && !source.delisted && <p className={styles.muted}>{m.unavailableLink}</p>}
      </section>
    })}
    {!sources.length && <p className={styles.muted}>{m.unavailableLink}</p>}
  </aside>
}

function Facts({ source, locale }: { source: GameSource & { details: StoreDetails }; locale: Locale }) {
  const m = profileCopy[locale]
  const { details: d } = source
  const systems = (['windows','mac','linux'] as const).filter(system => d.platforms?.[system]).map(system => m[system])
  const names = (v?: { id: string; name: string }[]) => v?.map(label => label.name).join(' · ')
  const rows = [
    [m.developers, d.developers?.join(' · ')], [m.publishers, d.publishers?.join(' · ')],
    [m.type, d.type], [m.categories, names(d.categories)], [m.languages, d.supported_languages],
  ]
  return <article className={styles.factBlock}>
    <h3>Steam · {source.external_key}</h3>
    <p className={styles.observation}>{marketLabel[locale][d.store_country]} · {d.locale} · {m.observed}{' '}
      <time dateTime={d.observed_at}>{utcDate(d.observed_at, locale)}</time>{d.status === 'historical' && ' · ' + m.historical}</p>
    {systems.length > 0 && <ul className={styles.chips}>{systems.map(system => <li key={system}>{system}</li>)}</ul>}
    <dl className={styles.facts}>{rows.map(([name, value]) => value && <div key={name}><dt>{name}</dt><dd lang={d.locale}>{value}</dd></div>)}

    </dl>
  </article>
}

function News({ profile, page }: { profile: Profile; page: ProfilePage }) {
  const m = profileCopy[page.locale]
  const [news, setNews] = useState(profile.news)
  const [status, setStatus] = useState<'idle' | 'loading' | 'failed'>('idle')
  const [unavailable, setUnavailable] = useState(profile.news_status === 'unavailable')
  async function load() {
    if (status === 'loading') return
    setStatus('loading')
    try {
      const reply = await readGameExtra({ data: { id: page.id, locale: page.locale, region: page.region, view: 'news', after: news.after } })
      if (reply.state !== 'ready' || !('items' in reply.data)) throw new Error('News unavailable')
      const updated = reply.data
      setNews(previous => ({ after: updated.after, items: [...previous.items, ...updated.items.filter(item =>
        !previous.items.some(p => p.app_id === item.app_id && p.gid === item.gid))] }))
      setUnavailable(false)
      setStatus('idle')
    } catch { setStatus('failed') }
  }
  const rows = news.items.flatMap((item: Story) => {
    const href = storyURL(item)
    return href ? [<li key={item.app_id + '/' + item.gid}>
      <p><span>Steam · {item.app_id}</span><time dateTime={item.published_at}>{utcDate(item.published_at, page.locale)}</time></p>
      {newsArticleID(item.article_id) ? <Link to="." search={{ article: item.article_id }} hash="news" lang={item.locale}>{item.title}</Link>
        : <a href={href} target="_blank" rel="noopener noreferrer" referrerPolicy="no-referrer">{item.title} <ArrowUpRightIcon size={15} aria-hidden="true" /></a>}
      {item.summary && <p lang={item.locale}>{item.summary}</p>}
    </li>] : []
  })
  return <section id="news" className={styles.section}>
    <h2>{m.news}</h2>
    {page.state === 'ready' && (page.article ? <NewsArticleView article={page.article} locale={page.locale} />
      : page.article === null ? <p role="status">{m.articleUnavailable}</p> : null)}
    {rows.length > 0 ? <ol className={styles.news}>{rows}</ol>
      : <p className={styles.muted}>{unavailable ? m.newsError : m.noNews}</p>}
    {status === 'failed' && <p role="status">{m.newsError}</p>}
    {(news.after || unavailable) && <button type="button" className={styles.button}
      disabled={status === 'loading'} onClick={() => void load()}>{status === 'loading' ? m.loading : status === 'failed' ? m.retry : m.more}</button>}
  </section>
}

function GameMediaSection({ ordered, page, steamLink }: {
  ordered: PublicGameGallery; page: ProfilePage; steamLink?: string
}) {
  const { id, locale, region } = page
  const m = profileCopy[locale]
  const [open, setOpen] = useState(false)
  const movieURL = (sources: import('./profile-data').SteamMovieSources) =>
    sources.mp4_max ?? sources.mp4_480 ?? sources.webm_max ?? sources.webm_480 ?? steamLink
  const noScriptLinks = ordered.items.map((item, i) => item.movie ?
    { label: item.movie.name || m.video + ' ' + (i + 1), url: item.movie.watch_url ?? movieURL(item.movie.sources) } :
    { label: (item.role === 'screenshot' ? m.screenshot : m.artwork) + ' ' + (i + 1), url: item.full_url ?? item.thumbnail_url })
  return <section id="media" className={styles.section}>
    <h2>{m.media}</h2>
    {ordered.fallback && <p className={styles.observation}>{m.mediaFallback} {ordered.locale === 'en'
      ? <span lang="en">English</span> : <span lang="zh">中文</span>}</p>}
    <button type="button" className={styles.button + ' ' + styles.galleryToggle} aria-expanded={open} aria-controls="game-gallery"
      onClick={() => setOpen(value => !value)}>{open ? m.closeMedia : m.openMedia}</button>
    <noscript>
      <p>{m.mediaNoJS}</p>
      <ul>{noScriptLinks.map(({ label, url }, i) => <li key={i}>
        {url ? <a href={url} rel="noreferrer">{label}</a> : label}
      </li>)}</ul>
    </noscript>
    <div id="game-gallery">
      {open && <Suspense fallback={<p role="status">{m.loading}</p>}>
        <Gallery ordered={ordered} locale={locale}
          loadPage={after => readGameGallery({ data: { id, locale, region, after } })} />
      </Suspense>}
    </div>
  </section>
}

export function GameProfileView({ page }: { page: ProfilePage }) {
  const m = profileCopy[page.locale]
  const { id, locale, region } = page
  const gallery = page.state === 'ready' ? page.profile.gallery_presentation : undefined
  const ordered = useMemo(() => selectPublishedGallery(gallery), [gallery])
  const [insights, setInsights] = useState(false)
  if (page.state !== 'ready') return <h1 className={styles.unavailable}>{m.unavailable}</h1>
  const p = page.profile
  const translation = p.localizations.find(entry => entry.locale === locale)
  const display = translation ?? p.localizations[0]
  const steam = p.sources.filter(s => s.platform_code === 'steam')
  const showMedia = ordered && (ordered.items.length > 0 || !!ordered.next)
  const cover = ordered?.cover?.full_url ?? ordered?.cover?.thumbnail_url ?? ordered?.portrait?.full_url
  const background = ordered?.background?.full_url
  const facts = steam.filter((s): s is GameSource & { details: StoreDetails } => !!s.details)
  const about = facts.find(s => s.details.description)
  const mainSource = p.sources.find(s => s.preferred && !s.demo && sourceURL(s)) ??
    steam.find(s => !s.demo && sourceURL(s)) ?? p.sources.find(s => !s.demo && sourceURL(s))
  const links = [['overview', m.about], ...(showMedia ? [['media',m.media]] : []),
    ...(p.published_details ? [['published-details',m.details]] : []),
    ...(p.steam_facts ? [['steam-facts',locale === 'zh' ? '发行与价格' : 'Release and prices']] : []),
    ['insights',m.insights], ['news',m.news], ...(facts.length ? [['facts',m.details]] : [])]
  return <div className={styles.profile}>
      {p.interactions && <InteractionDwell publicID={id} subject="games" />}
      <Link className={styles.back} to={gamePath('directory', locale, region)}><ArrowLeftIcon size={17} aria-hidden="true" />{m.browse}</Link>
      <header className={styles.hero} data-game-profile>
        {background && <img className={styles.heroBackground} src={background} alt="" referrerPolicy="no-referrer" />}
        <div>
          <h1 lang={display?.locale}>{display?.name ?? id}</h1>
          {display?.summary && <p className={styles.lede} lang={display.locale}>{display.summary}</p>}
          {!translation && display && <p className={styles.muted}>{m.untranslated}</p>}
          <ul className={styles.chips}>{[...new Set(p.sources.filter(s => s.active).map(source => platform(source, locale)))].map(label => <li key={label}>{label}</li>)}
            {p.runtime_platforms?.map(system => <li key={system}>{text[locale][system]}</li>)}
            {p.development_ended && <li>{locale === 'zh' ? '已停止开发' : 'Development ended'}</li>}
            {p.service_ended && <li>{locale === 'zh' ? '已停止服务' : 'Service ended'}</li>}
            {p.release?.early_access && <li>{locale === 'zh' ? '抢先体验' : 'Early Access'}</li>}
            {p.free_distribution && <li>{m.free}</li>}
          </ul>
          {mainSource && <a className={styles.primary} href={sourceURL(mainSource)} target="_blank" rel="noopener noreferrer" referrerPolicy="no-referrer"
            onClick={event => gameOutbound(id, mainSource.interaction_key, event)}
            onAuxClick={event => gameOutbound(id, mainSource.interaction_key, event)}>
            {m.visit} {platform(mainSource, locale)} <ArrowUpRightIcon size={18} aria-hidden="true" /></a>}
        </div>
        {cover && <Cover url={cover} hero />}
      </header>
      <nav className={styles.sections} aria-label={m.about}>{links.map(([key,label]) => <a key={key} href={'#' + key}>{label}</a>)}
        <a href="#stores">{m.stores}</a>
      </nav>
      <div className={styles.layout}>
        <div className={styles.content}>
          <section id="overview" className={styles.section}>
            <h2>{m.about}</h2>
            {about?.details.description ? <>
              <p className={styles.description} lang={about.details.locale}>{about.details.description}</p>
              <p className={styles.observation}>{m.fromSteam} · {about.external_key} · <time dateTime={about.details.observed_at}>{utcDate(about.details.observed_at, locale)}</time></p>
            </> : <p className={styles.description} lang={display?.locale}>{display?.summary ?? m.noPresentation}</p>}
            {!!p.supported_languages?.length && <p className={styles.observation}>{m.languages} · {p.supported_languages.map(code => siteLanguageName(code, locale)).join(' · ')}</p>}
            {!!p.official_links?.length && <SiteOfficialLinks links={p.official_links} locale={locale} />}
          </section>
          {showMedia && <GameMediaSection key={id + '/' + locale} ordered={ordered} page={page}
            steamLink={steam.map(sourceURL).find(Boolean)} />}
          {p.published_details && <ProfileRichDetails value={p.published_details} locale={locale} />}
          {!!p.taxonomy?.length && <section className={styles.section}>
            <h2>{locale === 'zh' ? '分类与标签' : 'Classification and tags'}</h2>
            <ul className={styles.profileTaxonomy}>{p.taxonomy.map(term => <li key={term.code}>
              <Link to={gamePath('directory', locale, page.region)}
                href={gamePath('directory', locale, page.region) + criteriaQuery(term.role === 'tag' ? { tag: term.code } : { genre: term.code })}>
                {term.name}
              </Link>
            </li>)}</ul>
          </section>}
          {!!p.system_requirements?.length && <SystemRequirements sources={p.system_requirements} locale={locale} />}
          {p.steam_facts && <SteamProfileFacts key={id + '/' + locale} value={p.steam_facts} page={page} />}
          <section id="insights" className={styles.section}>
            <h2>{m.insights}</h2>
            {steam.length === 0 ? <p className={styles.muted}>{m.noSteam}</p> : insights
              ? <Suspense fallback={<p role="status">{m.loading}</p>}><Insights page={page} sources={steam} /></Suspense>
              : <button type="button" className={styles.button} onClick={() => setInsights(true)}>{m.openInsights}</button>}
          </section>
          <News key={id + '/' + locale} profile={p} page={page} />
          {facts.length > 0 && <section id="facts" className={styles.section}><h2>{m.details}</h2>
            {facts.map(source => <Facts key={idOf(source)} source={source} locale={locale} />)}
          </section>}
        </div>
        <StoreRail id={id} sources={p.sources} locale={locale} primary={mainSource} />
      </div>
      {p.related.length > 0 && <section className={styles.related}><h2>{m.related}</h2><ul>{p.related.map(item => {
        const name = item.localizations.find(entry => entry.locale === locale) ?? item.localizations[0]
        return <li key={item.public_id}><Link to={entityPath('games', item.public_id, item.slug, locale, region)}>
          <Cover url={item.cover?.thumbnail_url ?? item.cover?.full_url} /><strong lang={name?.locale}>{name?.name ?? item.public_id}</strong>
        </Link></li>
      })}</ul></section>}
    </div>
}
