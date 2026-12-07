import { useId, type MouseEventHandler } from 'react'
import { Link } from '@tanstack/react-router'
import { ArrowRightIcon } from '@phosphor-icons/react/dist/ssr/ArrowRight'
import { ArrowUpRightIcon } from '@phosphor-icons/react/dist/ssr/ArrowUpRight'
import { CaretDownIcon } from '@phosphor-icons/react/dist/ssr/CaretDown'
import type { Locale, Region } from '../locale-path'
import { ButtonLink } from '../main/ui/actions'
import { Tag } from '../main/ui/data-display'
import { SectionHeader } from '../main/ui/editorial'
import { Breadcrumb } from '../main/ui/navigation'
import { addedDate, SiteLogo } from '../navigation/cards'
import { directoryHref, emptyCriteria, type CategoryCode } from '../navigation/data'
import { categories, copy as navigationCopy } from '../navigation/messages'
import { yearbookPath } from '../yearbook/path'
import type { Localized } from './detail-server'
import type { Technology } from './site-profile-data'
import { siteProfileCopy as copy } from './site-profile-messages'
import styles from './site-profile.module.scss'

type Context = { locale: Locale; region: Region }

export function SiteIdentity({ display, locale, region, logo, category, primary, outbound, heading: Heading = 'h1' }: Context & {
  display: Localized; logo?: string; category?: CategoryCode; primary?: string; outbound?: MouseEventHandler<HTMLAnchorElement>; heading?: 'h1' | 'h4'
}) {
  const m = copy[locale], channel = navigationCopy[locale]
  const crumbs = [{ href: directoryHref(locale, region), label: channel.directory, internal: true }]
  if (category) crumbs.push({ href: directoryHref(locale, region, { ...emptyCriteria, category: [category] }), label: categories[category][locale], internal: true })
  return <header className={styles.identity}>
    <Breadcrumb items={crumbs} current={display.name} currentLang={display.locale} label={m.breadcrumb} />
    <div className={styles.identityRow}>
      <SiteLogo className={styles.mark} src={logo} name={display.name} locale={display.locale} />
      <div className={styles.identityCopy}>
        <Heading className={styles.title} lang={display.locale}>{display.name}</Heading>
        {primary && <p className={styles.domain}>{new URL(primary).host}</p>}
        {display.summary && <p className={styles.summary} lang={display.locale}>{display.summary}</p>}
        {display.locale !== locale && <p className={styles.metadata}>{m.untranslated}</p>}
      </div>
      {primary && <ButtonLink className={styles.visit} href={primary} target="_blank" rel="noopener noreferrer" aria-description={channel.newTab}
        onClick={outbound} onAuxClick={outbound}>{channel.visit}<ArrowUpRightIcon size={16} aria-hidden /></ButtonLink>}
    </div>
  </header>
}

const technologyNames: Record<string, string> = {
  wordpress: 'WordPress', ghost: 'Ghost', drupal: 'Drupal', discourse: 'Discourse', xenforo: 'XenForo', mediawiki: 'MediaWiki',
  nextjs: 'Next.js', nuxt: 'Nuxt', astro: 'Astro', vercel: 'Vercel', netlify: 'Netlify', 'github-pages': 'GitHub Pages',
  cloudflare: 'Cloudflare', fastly: 'Fastly', cloudfront: 'Amazon CloudFront', nginx: 'NGINX', apache: 'Apache', caddy: 'Caddy',
}

export function SiteTechnologyOverview({ facts, locale, heading = 'h2' }: { facts: Technology[]; locale: Locale; heading?: 'h2' | 'h4' }) {
  const id = useId()
  const m = copy[locale]
  const http = facts.find(fact => fact.kind === 'http')
  const tls = facts.find(fact => fact.kind === 'tls')
  const detected = facts.flatMap(fact => {
    const name = fact.technology && technologyNames[fact.technology]
    return fact.kind === 'fingerprint' && name ? [{ fact, name }] : []
  })
  if (!http && !tls && !detected.length) return null
  return <section aria-labelledby={id}>
    <SectionHeader id={id} as={heading} title={m.technology} variant="compact" />
    <div className={styles.observations}>
      {(http || tls) && <dl>
        {http && <div className={styles.observation}><dt>{m.http}</dt><dd><strong>{http.http_status}</strong>
          <span>{m.observed} <ObservationDate value={http.last_observed_at} locale={locale} /></span></dd></div>}
        {tls && <div className={styles.observation}><dt>{m.tls}</dt><dd><span>{m.verified}</span>
          <ObservationDate value={tls.last_observed_at} locale={locale} /></dd></div>}
      </dl>}
      {detected.length > 0 && <details className={styles.disclosure}>
        <summary className={styles.observation}><span>{m.detected}</span>
          <span className={styles.technologyTags}>{detected.map(({ name }) => <Tag key={name}>{name}</Tag>)}</span>
          <CaretDownIcon size={14} aria-hidden />
        </summary>
        <div className={styles.evidence}>
          <p className={styles.metadata}>{m.passive}</p>
          <ul>{detected.map(({ fact, name }) => <li key={name}>
            <strong>{name}</strong>
            <span>{m.source} {fact.source}{fact.confidence && <> · {m[fact.confidence]}</>}</span>
            <span>{m.observed} <ObservationDate value={fact.last_observed_at} locale={locale} /></span>
            {fact.first_observed_at && <span>{m.firstObserved} <ObservationDate value={fact.first_observed_at} locale={locale} /></span>}
          </li>)}</ul>
        </div>
      </details>}
    </div>
  </section>
}

function ObservationDate({ value, locale }: { value: string; locale: Locale }) {
  return <time dateTime={value}>{addedDate(value, locale)}</time>
}

export function SiteYearbooks({ years, publicID, slug, locale, region, heading = 'h2' }: Context & {
  years: number[]; publicID: string; slug: string; heading?: 'h2' | 'h4'
}) {
  const id = useId()
  const m = copy[locale]
  const ordered = [...new Set(years)].sort((a, b) => b - a)
  if (!ordered.length) return null
  return <section aria-labelledby={id}>
    <SectionHeader id={id} as={heading} title={m.yearbooks} variant="compact" />
    <ul className={styles.yearbooks}>{ordered.map((year, index) => <li key={year}>
      <Link className={styles.yearbook} data-featured={index === 0 || undefined}
        to={yearbookPath(publicID, slug, year, locale, region)} preload={false}>
        {index === 0 && <SiteYearbookCover year={year} />}
        {m.year(year)}<ArrowRightIcon size={16} aria-hidden />
      </Link>
    </li>)}</ul>
  </section>
}

export function SiteYearbookCover({ year }: { year: number }) {
  return <span className={styles.yearCover} aria-hidden>{year}</span>
}
