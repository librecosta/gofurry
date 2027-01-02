import { useId } from 'react'
import { Link } from '@tanstack/react-router'
import { entityPath } from '../catalog/public-path'
import { InternalLink } from '../main/ui/actions'
import { HeatScore } from '../main/ui/data-display'
import { Metadata } from '../main/ui/editorial'
import { Skeleton } from '../main/ui/feedback'
import { addedDate, categoryLabel, localization, SiteLogo, SiteTags, SiteVisit, type CardContext } from './cards'
import type { Card, Sort } from './data'
import { copy } from './messages'
import { operatingCopy, SiteOperatingBadge } from './site-operating'
import styles from './directory-card.module.scss'

export function DirectoryCard({ site, ctx, sort }: { site: Card; ctx: CardContext; sort: Sort }) {
  const { locale } = ctx
  const titleId = useId()
  const label = localization(site, locale)
  const profile = entityPath('sites', site.public_id, site.slug, locale)
  const viewProfile = site.operating_status === 'closed' || site.operating_status === 'suspended' && !site.visit_url
  const date = sort === 'published_desc' ? addedDate(site.first_published_at, locale) : null
  const heat = sort === 'heat_7d' ? site.heat_score : undefined
  return <article className={styles.card} data-site-id={site.public_id}>
    <Link className={styles.identity} to={profile} preload={false} aria-labelledby={titleId}>
      <SiteLogo className={styles.logo} name={label.name} locale={label.locale} src={site.logo_url} />
      <div>
        <h2 id={titleId} className={styles.name} lang={label.locale} title={label.name}>{label.name}</h2>
        <Metadata items={[{ text: categoryLabel(site, locale) }]} />
        <SiteOperatingBadge status={site.operating_status} locale={locale} />
      </div>
    </Link>
    {label.summary && <p className={styles.summary} lang={label.locale}>{label.summary}</p>}
    <div className={styles.footer}>
      {date && <Metadata items={[{ text: date, dateTime: site.first_published_at! }]} />}
      <HeatScore value={heat} locale={locale} />
      {(site.tags.length > 0 || site.visit_url || viewProfile) && <div className={styles.actions}>
        <div className={styles.tags}><SiteTags site={site} ctx={ctx} /></div>
        {viewProfile ? <InternalLink variant="footer" to={profile} className={styles.visit} preload={false}>{operatingCopy[locale].viewProfile}</InternalLink>
          : <SiteVisit site={site} ctx={ctx} className={styles.visit} label={copy[locale].visitShort} />}
      </div>}
    </div>
  </article>
}

export function DirectoryCardSkeleton({ showFact = false }: { showFact?: boolean }) {
  return <div className={styles.card} data-directory-skeleton aria-hidden>
    <div className={styles.identity}>
      <Skeleton className={styles.logo} />
      <div className={styles.skeletonLines}><Skeleton /><Skeleton /></div>
    </div>
    <div className={styles.skeletonLines}><Skeleton /><Skeleton /></div>
    <div className={styles.footer}>
      {showFact && <div className={styles.skeletonFact}><Skeleton /></div>}
      <div className={styles.actions}><Skeleton className={styles.skeletonTag} /><Skeleton className={styles.skeletonVisit} /></div>
    </div>
  </div>
}
