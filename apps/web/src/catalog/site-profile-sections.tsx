import { useId, type MouseEventHandler } from 'react'
import { Link } from '@tanstack/react-router'
import { ArrowRightIcon } from '@phosphor-icons/react/dist/ssr/ArrowRight'
import { ArrowUpRightIcon } from '@phosphor-icons/react/dist/ssr/ArrowUpRight'
import { CaretDownIcon } from '@phosphor-icons/react/dist/ssr/CaretDown'
import type { Locale, Region } from '../locale-path'
import { ButtonLink } from '../main/ui/actions'
import { HeatScore, Metric, Status, Table, Tag } from '../main/ui/data-display'
import type { CategoricalPalette } from '../main/ui/categorical-colors'
import { Metadata, SectionHeader } from '../main/ui/editorial'
import type { FeedbackTone } from '../main/ui/feedback'
import { Breadcrumb } from '../main/ui/navigation'
import { addedDate, SiteLogo } from '../navigation/cards'
import { directoryHref, emptyCriteria, type CategoryCode } from '../navigation/data'
import { categories, copy as navigationCopy } from '../navigation/messages'
import type { OperatingStatus } from '../navigation/contracts'
import { operatingCopy, SiteOperatingBadge } from '../navigation/site-operating'
import { yearbookPath } from '../yearbook/path'
import { yearbookCopy } from '../yearbook/messages'
import type { Localized } from './detail-server'
import type { SiteStats, Technology, TechnologyCategory, YearbookEdition } from './site-profile-data'
import { siteProfileCopy as copy } from './site-profile-messages'
import styles from './site-profile.module.scss'

type Context = { locale: Locale; region: Region }

export function SiteIdentity({ display, locale, region, logo, category, primary, status = 'active', effectiveOn, visitAllowed, outbound, heading: Heading = 'h1' }: Context & {
  display: Localized; logo?: string; category?: CategoryCode; primary?: string; outbound?: MouseEventHandler<HTMLAnchorElement>; heading?: 'h1' | 'h4'
  status?: OperatingStatus; effectiveOn?: string; visitAllowed: boolean
}) {
  const m = copy[locale], channel = navigationCopy[locale]
  const operating = operatingCopy[locale]
  const date = status === 'active' ? null : addedDate(effectiveOn ?? null, locale)
  const crumbs = [{ href: directoryHref(locale, region), label: channel.directory, internal: true }]
  if (category) crumbs.push({ href: directoryHref(locale, region, { ...emptyCriteria, category: [category] }), label: categories[category][locale], internal: true })
  return <header className={styles.identity}>
    <Breadcrumb items={crumbs} current={display.name} currentLang={display.locale} label={m.breadcrumb} />
    <div className={styles.identityRow}>
      <SiteLogo className={styles.mark} src={logo} name={display.name} locale={display.locale} />
      <div className={styles.identityCopy}>
        <div className={styles.titleRow}>
          <Heading className={styles.title} lang={display.locale}>{display.name}</Heading>
          <SiteOperatingBadge status={status} locale={locale} />
        </div>
        {primary && <p className={styles.domain}>{new URL(primary).host}</p>}
        {display.summary && <p className={styles.summary} lang={display.locale}>{display.summary}</p>}
        {date && <p className={styles.metadata}>{operating.effective} <time dateTime={effectiveOn}>{date}</time></p>}
        {display.locale !== locale && <p className={styles.metadata}>{m.untranslated}</p>}
      </div>
      {primary && visitAllowed && <ButtonLink className={styles.visit} href={primary} target="_blank" rel="noopener noreferrer" aria-description={channel.newTab}
        onClick={outbound} onAuxClick={outbound}>{status === 'read_only' ? operating.visitArchive : channel.visit}<ArrowUpRightIcon size={16} aria-hidden /></ButtonLink>}
    </div>
  </header>
}

const technologyNames: Record<string, string> = {
  wordpress: 'WordPress', ghost: 'Ghost', drupal: 'Drupal', discourse: 'Discourse', xenforo: 'XenForo', mediawiki: 'MediaWiki',
  nextjs: 'Next.js', nuxt: 'Nuxt', astro: 'Astro', vercel: 'Vercel', netlify: 'Netlify', 'github-pages': 'GitHub Pages',
  cloudflare: 'Cloudflare', fastly: 'Fastly', cloudfront: 'Amazon CloudFront', nginx: 'NGINX', apache: 'Apache', caddy: 'Caddy',
}

const technologyPalettes: Record<TechnologyCategory, CategoricalPalette | undefined> = {
  cms: 'terracotta', community: 'teal', framework: 'violet', edge_hosting: 'blue', server: undefined,
}

const englishMonths = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']

function statisticsDateRange(start: string, end: string, locale: Locale) {
  const [startYear, startMonth, startDay] = start.split('-').map(Number)
  const [endYear, endMonth, endDay] = end.split('-').map(Number)
  const sameYear = startYear === endYear
  const sameMonth = sameYear && startMonth === endMonth
  if (locale === 'zh') {
    const first = `${startYear}年${startMonth}月${startDay}日`
    if (start === end) return first
    return `${first} – ${sameYear ? '' : `${endYear}年`}${sameMonth ? '' : `${endMonth}月`}${endDay}日`
  }
  const last = `${endDay} ${englishMonths[endMonth - 1]} ${endYear}`
  if (start === end) return last
  const first = sameMonth ? String(startDay) : `${startDay} ${englishMonths[startMonth - 1]}${sameYear ? '' : ` ${startYear}`}`
  return `${first} – ${last}`
}

export function SiteStatistics({ stats, locale, heading = 'h2' }: { stats: SiteStats; locale: Locale; heading?: 'h2' | 'h4' }) {
  const id = useId()
  const m = copy[locale]
  const { heat_score: heat, total_detail_views: views, total_outbound_clicks: clicks,
    detail_views: weeklyViews, outbound_clicks: weeklyClicks, window_start: start, window_end: end } = stats
  if (heat === undefined && views === undefined && clicks === undefined) return null
  const range = statisticsDateRange(start, end, locale)
  const signed = new Intl.NumberFormat(locale, { signDisplay: 'always' })
  const weekly = (count?: number) => count === undefined ? undefined : `${m.days} ${signed.format(count)}`

  return <section aria-labelledby={id}>
    <div className={styles.statisticsHeading}>
      <SectionHeader id={id} as={heading} title={m.statistics} variant="compact" />
      <span className={styles.metadata}>{range} UTC</span>
    </div>
    <div className={styles.metrics}>
      {heat !== undefined && <Metric label={m.popularity} value={<HeatScore value={heat} locale={locale} size="metric" />} description={m.days} />}
      {views !== undefined && <Metric label={m.views} value={views.toLocaleString(locale)} description={weekly(weeklyViews)} />}
      {clicks !== undefined && <Metric label={m.clicks} value={clicks.toLocaleString(locale)} description={weekly(weeklyClicks)} />}
    </div>
    <p className={styles.statisticsScope}>{m.statisticsScope}</p>
  </section>
}

export function SiteTechnologyOverview({ facts, locale, heading = 'h2', initiallyOpen, historical }: {
  facts: Technology[]; locale: Locale; heading?: 'h2' | 'h4'; initiallyOpen?: boolean; historical?: boolean
}) {
  const id = useId()
  const m = copy[locale]
  const http = facts.find(fact => fact.kind === 'http')
  const tls = facts.find(fact => fact.kind === 'tls')
  const detected = facts.filter((fact): fact is Fingerprint => fact.kind === 'fingerprint' && Object.hasOwn(technologyNames, fact.technology))
  if (!http && !tls && !detected.length) return null
  return <section aria-labelledby={id}>
    <SectionHeader id={id} as={heading} title={m.technology} variant="compact" />
    {historical && <p className={styles.historyLabel}>{operatingCopy[locale].historical}</p>}
    <div className={styles.observations}>
      {(http || tls) && <dl>
        {http && <div className={styles.observation}><dt>{m.http}</dt><dd>
          <Status variant="text" tone={httpTone(http)}>{http.http_status}</Status>
          <ObservationStamp fact={http} locale={locale} />
        </dd></div>}
        {tls && <div className={styles.observation}><dt>{m.tls}</dt><dd>
          <Status variant="text" tone={tls.connection_tls_version && tls.observation_state === 'recent_observation' ? 'success' : 'neutral'}>
            {tls.connection_tls_version ?? m.verified}
          </Status>
          <ObservationStamp fact={tls} locale={locale} />
        </dd></div>}
      </dl>}
      {detected.length > 0 && <details className={styles.disclosure} open={initiallyOpen}>
        <summary className={styles.observation}><span>{m.detected}</span>
          <span className={styles.technologyTags}>{detected.map(fact => <Tag key={fact.technology} palette={fact.category && technologyPalettes[fact.category]}>
            {technologyNames[fact.technology]}
          </Tag>)}</span>
          <CaretDownIcon size={14} aria-hidden />
        </summary>
        <TechnologyTable facts={detected} locale={locale} />
      </details>}
    </div>
  </section>
}

type Fingerprint = Extract<Technology, { kind: 'fingerprint' }>

function TechnologyTable({ facts, locale }: { facts: Fingerprint[]; locale: Locale }) {
  const m = copy[locale]
  const sources = [...new Set(facts.map(fact => fact.source))]
  return <div className={styles.evidence}>
    <Table caption={m.passive} size="compact" variant="striped" minInlineSize="29rem">
      <thead><tr>
        <th scope="col">{m.technologyName}</th><th scope="col">{m.category}</th><th scope="col">{m.confidence}</th>
        <th scope="col">{m.firstObserved}</th><th scope="col">{m.observed}</th>
      </tr></thead>
      <tbody>{facts.map(fact => <tr key={fact.technology}>
        <th scope="row">{technologyNames[fact.technology]}</th>
        <td>{fact.category ? <Tag palette={technologyPalettes[fact.category]}>{m.technologyCategories[fact.category]}</Tag> : m.unknown}</td>
        <td>{m[fact.confidence]}</td>
        <td className={styles.technologyDate}>{fact.first_observed_at ? <ObservationDate value={fact.first_observed_at} locale={locale} /> : m.unknown}</td>
        <td className={styles.technologyDate}><ObservationDate value={fact.last_observed_at} locale={locale} />
          {fact.observation_state === 'last_observed' && <div className={styles.metadata}>{m.historical}</div>}
        </td>
      </tr>)}</tbody>
    </Table>
    <div className={styles.observationSources}>{sources.map(source => <p className={styles.metadata} key={source}>
      {m.source} · {source}{sources.length > 1 && ` · ${facts.filter(fact => fact.source === source).map(fact => technologyNames[fact.technology]).join(', ')}`}
    </p>)}</div>
  </div>
}

function httpTone(fact: Extract<Technology, { kind: 'http' }>): FeedbackTone {
  const status = fact.http_status
  if (fact.observation_state === 'last_observed' || status < 200) return 'neutral'
  if (status < 300) return 'success'
  if (status < 400 || status === 403 || status === 429) return 'warning'
  return 'danger'
}

function ObservationStamp({ fact, locale }: { fact: Technology; locale: Locale }) {
  const m = copy[locale]
  return <span className={styles.observationStamp}>
    {fact.observation_state === 'last_observed' ? m.historical : m.observed}{' '}
    <ObservationDate value={fact.last_observed_at} locale={locale} />
  </span>
}

function ObservationDate({ value, locale }: { value: string; locale: Locale }) {
  return <time dateTime={value}>{addedDate(value, locale)}</time>
}

export function SiteYearbooks({ years, publicID, slug, locale, region, heading = 'h2' }: Context & {
  years: YearbookEdition[]; publicID: string; slug: string; heading?: 'h2' | 'h4'
}) {
  const id = useId()
  const m = copy[locale]
  const ordered = [...years].sort((a, b) => b.year - a.year)
  if (!ordered.length) return null
  return <section aria-labelledby={id}>
    <SectionHeader id={id} as={heading} title={m.yearbooks} variant="compact" />
    <ul className={styles.yearbooks}>{ordered.map((edition, index) => <li key={edition.year}>
      <Link className={styles.yearbook} data-featured={index === 0 || undefined}
        to={yearbookPath(publicID, slug, edition.year, locale, region)} preload={false}>
        {index === 0 && <SiteYearbookCover year={edition.year} />}
        <span>{m.year(edition.year)}
          {edition.edition === 'current' && <Metadata items={[
            { text: yearbookCopy[locale].inProgress },
            { text: yearbookCopy[locale].updated(addedDate(edition.updated_at, locale) ?? edition.updated_at), dateTime: edition.updated_at },
          ]} />}
        </span><ArrowRightIcon size={16} aria-hidden />
      </Link>
    </li>)}</ul>
  </section>
}

export function SiteYearbookCover({ year }: { year: number }) {
  return <span className={styles.yearCover} aria-hidden>{year}</span>
}
