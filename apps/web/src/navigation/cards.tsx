import { useRef, useEffect, useState } from 'react'
import { Link } from '@tanstack/react-router'
import { ArrowUpRightIcon } from '@phosphor-icons/react/dist/ssr/ArrowUpRight'
import { entityPath } from '../catalog/public-path'
import type { Locale, Region } from '../locale-path'
import { type Card, type Term } from './data'
import { categories, copy } from './messages'
import { siteOutbound } from './site-interactions'
import styles from './sites.module.scss'

export type CardContext = { locale: Locale; region: Region; interactions: boolean; tags?: Term[] }

function LogoImage({ src }: { src: string }) {
  const ref = useRef<HTMLImageElement>(null)
  const [failed, setFailed] = useState(false)
  useEffect(() => { if (ref.current?.complete && !ref.current.naturalWidth) setFailed(true) }, [])
  if (failed) return null
  return <img ref={ref} src={src} alt="" loading="lazy" decoding="async" referrerPolicy="no-referrer"
    className={styles.logoImage} onError={() => setFailed(true)} />
}

export function localization(site: Card, locale: Locale) {
  return site.localizations.find(item => item.locale === locale) ?? site.localizations[0]!
}

export function SiteLogo({ name, locale, src, className }: { name: string; locale: Locale; src?: string; className?: string }) {
  const initial = Array.from(name.trim())[0]?.toLocaleUpperCase(locale)
  return <span className={className ? styles.logo + ' ' + className : styles.logo} aria-hidden="true"><span>{initial}</span>
    {src && <LogoImage key={src} src={src} />}
  </span>
}

function SiteName({ site, ctx }: { site: Card; ctx: CardContext }) {
  const label = localization(site, ctx.locale)
  return <Link to={entityPath('sites', site.public_id, site.slug, ctx.locale, ctx.region)} lang={label.locale} preload={false}>{label.name}</Link>
}

export function SiteVisit({ site, ctx, iconOnly, className = styles.visit }: { site: Card; ctx: CardContext; iconOnly?: boolean; className?: string }) {
  if (!site.visit_url) return null
  const m = copy[ctx.locale]
  const visit = ctx.interactions ? (event: Parameters<typeof siteOutbound>[1]) => siteOutbound(site.public_id, event) : undefined
  return <a className={className} href={site.visit_url} target="_blank" rel="noopener noreferrer" onClick={visit} onAuxClick={visit}
    aria-label={`${m.visit} · ${localization(site, ctx.locale).name} (${m.newTab})`}>{!iconOnly && m.visit}<ArrowUpRightIcon size={15} aria-hidden="true" /></a>
}

export function addedDate(value: string | null, locale: Locale) {
  if (!value || !Number.isFinite(Date.parse(value))) return null
  return new Intl.DateTimeFormat(locale === 'zh' ? 'zh-CN' : 'en-GB', { dateStyle: 'medium', timeZone: 'UTC' }).format(new Date(value))
}

export function SiteCard({ site, ctx, compact }: { site: Card; ctx: CardContext; compact?: boolean }) {
  const label = localization(site, ctx.locale)
  const facets = [...site.tags.slice(0, 2).map(tag => ctx.tags?.find(term => term.code === tag)?.[ctx.locale] ?? tag)]
  return <article className={compact ? styles.compactCard : styles.card} data-site-id={site.public_id}>
    <div className={styles.identity}><SiteLogo name={label.name} locale={label.locale} src={site.logo_url} />
      <div><h3><SiteName site={site} ctx={ctx} /></h3><div className={styles.muted}>{categoryLabel(site, ctx.locale)}</div></div>
    </div>
    {!compact && <>
      {label.summary && <p className={styles.summary} lang={label.locale}>{label.summary}</p>}
      {facets.length > 0 && <ul className={styles.facets}>{facets.map((value, index) => <li key={index}>{value}</li>)}</ul>}
      <div className={styles.cardFooter}><SiteVisit site={site} ctx={ctx} /></div>
    </>}
  </article>
}

export function categoryLabel(site: Card, locale: Locale) {
  return site.primary_category ? categories[site.primary_category][locale] : copy[locale].uncategorized
}
