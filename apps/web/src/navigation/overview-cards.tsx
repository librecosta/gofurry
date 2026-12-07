import { useId } from 'react'
import { Link } from '@tanstack/react-router'
import { ChatsCircleIcon } from '@phosphor-icons/react/dist/ssr/ChatsCircle'
import { ImageIcon } from '@phosphor-icons/react/dist/ssr/Image'
import { BookOpenIcon } from '@phosphor-icons/react/dist/ssr/BookOpen'
import { ToolboxIcon } from '@phosphor-icons/react/dist/ssr/Toolbox'
import { StorefrontIcon } from '@phosphor-icons/react/dist/ssr/Storefront'
import { NewspaperIcon } from '@phosphor-icons/react/dist/ssr/Newspaper'
import { GameControllerIcon } from '@phosphor-icons/react/dist/ssr/GameController'
import { CalendarDotsIcon } from '@phosphor-icons/react/dist/ssr/CalendarDots'
import { entityPath } from '../catalog/public-path'
import type { Locale, Region } from '../locale-path'
import { Metadata } from '../main/ui/editorial'
import type { CategoricalPalette } from '../main/ui/categorical-colors'
import { HeatScore, Tag } from '../main/ui/data-display'
import { addedDate, categoryLabel, localization, SiteLogo, SiteVisit, type CardContext } from './cards'
import { directoryHref, emptyCriteria, type Card, type CategoryCode } from './data'
import { categories, copy } from './messages'
import styles from './overview.module.scss'

const categoryAppearance = {
  community: { icon: ChatsCircleIcon, palette: 'blue' },
  gallery: { icon: ImageIcon, palette: 'rose' },
  literature: { icon: BookOpenIcon, palette: 'olive' },
  resources: { icon: ToolboxIcon, palette: 'teal' },
  marketplace: { icon: StorefrontIcon, palette: 'terracotta' },
  knowledge: { icon: NewspaperIcon, palette: 'indigo' },
  gaming: { icon: GameControllerIcon, palette: 'violet' },
  events: { icon: CalendarDotsIcon, palette: 'amber' },
} satisfies Record<CategoryCode, { icon: typeof ChatsCircleIcon; palette: CategoricalPalette }>

const tagPalettes: Partial<Record<string, CategoricalPalette>> = {
  forum: 'blue', portfolio: 'rose', fursuit: 'terracotta', tutorial: 'teal', wiki: 'indigo', directory: 'indigo',
  podcast: 'blue', webcomic: 'rose', roleplay: 'violet', modding: 'violet', convention: 'amber',
}

export function CategoryTile({ code, count, locale, region }: { code: CategoryCode; count: number; locale: Locale; region: Region }) {
  const { icon: Icon, palette } = categoryAppearance[code]
  return <Link className={styles.category} to={directoryHref(locale, region, { ...emptyCriteria, category: [code] })}>
    <span className={styles.categoryTop}>
      <Icon size={20} style={{ color: `var(--category-${palette}-text)` }} aria-hidden />
      <span aria-label={copy[locale].results(count)}>{count.toLocaleString(locale)}</span>
    </span>
    <span>{categories[code][locale]}</span>
  </Link>
}

function SiteIdentity({ site, ctx, title: Title }: { site: Card; ctx: CardContext; title: 'h3' | 'span' }) {
  const label = localization(site, ctx.locale)
  const titleId = useId()
  return <Link className={styles.identity} to={entityPath('sites', site.public_id, site.slug, ctx.locale, ctx.region)} preload={false} aria-labelledby={titleId}>
    <SiteLogo name={label.name} locale={label.locale} src={site.logo_url} className={styles.logo} />
    <div className={styles.identityCopy}>
      <Title className={styles.name} lang={label.locale} id={titleId}>{label.name}</Title>
      <Metadata items={[{ text: categoryLabel(site, ctx.locale) }]} />
    </div>
  </Link>
}

export function OverviewSiteCard({ site, ctx, variant }: { site: Card; ctx: CardContext; variant: 'featured' | 'recent' }) {
  const label = localization(site, ctx.locale)
  const featured = variant === 'featured'
  const date = featured ? null : addedDate(site.first_published_at, ctx.locale)
  const tags = site.tags.slice(0, 2).map(code => ({ code, label: ctx.tags?.find(term => term.code === code)?.[ctx.locale] ?? code }))
  return <article className={styles.siteCard} data-variant={variant} data-site-id={site.public_id}>
    <SiteIdentity site={site} ctx={ctx} title="h3" />
    {label.summary && <p className={styles.summary} lang={label.locale}>{label.summary}</p>}
    {(tags.length > 0 || date || site.visit_url) && <div className={styles.cardFooter}>
      <div className={styles.tags}>{tags.map(tag => <Tag key={tag.code} palette={tagPalettes[tag.code]}>{tag.label}</Tag>)}</div>
      {date && <div className={styles.date}><Metadata items={[{ text: date, dateTime: site.first_published_at! }]} /></div>}
      <SiteVisit site={site} ctx={ctx} iconOnly={!featured} className={featured ? styles.visit : styles.visitIcon} />
    </div>}
  </article>
}

function SiteRow({ site, ctx, ranked }: { site: Card; ctx: CardContext; ranked?: boolean }) {
  return <li className={styles.siteRow} data-site-id={site.public_id} value={ranked ? site.rank : undefined}>
    {ranked && <span className={styles.rank} aria-hidden>{site.rank}</span>}
    <SiteIdentity site={site} ctx={ctx} title="span" />
    {ranked ? <HeatScore value={site.heat_score} locale={ctx.locale} /> : <SiteVisit site={site} ctx={ctx} className={styles.visitIcon} iconOnly />}
  </li>
}

export function RankedSiteList({ sites, ctx }: { sites: readonly Card[]; ctx: CardContext }) {
  return <ol className={styles.rows}>{sites.map(site => <SiteRow key={site.public_id} site={site} ctx={ctx} ranked />)}</ol>
}

export function RandomSiteList({ sites, ctx }: { sites: readonly Card[]; ctx: CardContext }) {
  return <ul className={styles.randomRows}>{sites.map(site => <SiteRow key={site.public_id} site={site} ctx={ctx} />)}</ul>
}
