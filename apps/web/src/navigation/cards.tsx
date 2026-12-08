import { useRef, useEffect, useState } from 'react'
import { ArrowUpRightIcon } from '@phosphor-icons/react/dist/ssr/ArrowUpRight'
import type { Locale, Region } from '../locale-path'
import { IconLink, Link } from '../main/ui/actions'
import { Tag } from '../main/ui/data-display'
import { type Card, type Term } from './data'
import { categories, copy } from './messages'
import { siteOutbound } from './site-interactions'
import { operatingCopy } from './site-operating'
import { tagPalettes } from './palettes'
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

export function SiteVisit({ site, ctx, iconOnly, label, className }: { site: Card; ctx: CardContext; iconOnly?: boolean; label?: string; className?: string }) {
  if (!site.visit_url) return null
  const m = copy[ctx.locale]
  const wording = site.operating_status === 'read_only' ? operatingCopy[ctx.locale].visitArchive : m.visit
  const visit = ctx.interactions ? (event: Parameters<typeof siteOutbound>[1]) => siteOutbound(site.public_id, event) : undefined
  const link = { className, href: site.visit_url, target: '_blank', rel: 'noopener noreferrer', onClick: visit, onAuxClick: visit,
    'aria-label': `${wording} · ${localization(site, ctx.locale).name} (${m.newTab})` }
  return iconOnly ? <IconLink {...link}><ArrowUpRightIcon /></IconLink>
    : <Link {...link} variant="footer" externalIcon>{site.operating_status === 'read_only' ? wording : label ?? wording}</Link>
}

export function addedDate(value: string | null, locale: Locale) {
  if (!value || !Number.isFinite(Date.parse(value))) return null
  return new Intl.DateTimeFormat(locale === 'zh' ? 'zh-CN' : 'en-GB', { dateStyle: 'medium', timeZone: 'UTC' }).format(new Date(value))
}

export function SiteTags({ site, ctx }: { site: Card; ctx: CardContext }) {
  return site.tags.slice(0, 2).map(code => <Tag key={code} palette={tagPalettes[code]}>
    {ctx.tags?.find(term => term.code === code)?.[ctx.locale] ?? code}
  </Tag>)
}

export function categoryLabel(site: Card, locale: Locale) {
  return site.primary_category ? categories[site.primary_category][locale] : copy[locale].uncategorized
}
