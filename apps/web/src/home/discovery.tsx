import { useState } from 'react'
import { CaretDownIcon } from '@phosphor-icons/react/dist/ssr/CaretDown'
import { CaretUpIcon } from '@phosphor-icons/react/dist/ssr/CaretUp'
import { Button } from '../main/ui/actions'
import { Link } from '@tanstack/react-router'
import { entityPath } from '../catalog/public-path'
import { displayCopy } from '../games/data'
import { localizedPath, type Locale } from '../locale-path'
import { SectionHeader } from '../main/ui/editorial'
import { SiteLogo } from '../navigation/cards'
import { SiteOperatingBadge } from '../navigation/site-operating'
import type { Card } from '../navigation/data'
import { categories, copy as sitesCopy } from '../navigation/messages'
import styles from './discovery.module.scss'

export function FeaturedSites({ locale, sites }: { locale: Locale; sites: Card[] }) {
  const [expanded, setExpanded] = useState(false)
  if (!sites.length) return null
  const Chevron = expanded ? CaretUpIcon : CaretDownIcon
  const labels = locale === 'zh' ? ['展开全部精选网站', '收起精选网站'] : ['Show all featured sites', 'Show fewer sites']
  return <section aria-labelledby="featured-sites">
    <SectionHeader title={locale === 'zh' ? '精选网站' : 'Featured Sites'} id="featured-sites"
      action={{ label: locale === 'zh' ? '探索网站' : 'Explore sites', href: localizedPath('/sites', locale), internal: true }} />
    <ul id="featured-site-list" data-expanded={expanded} className={styles.siteList} role="list">
      {sites.map(site => {
        const { name, summary, locale: language } = displayCopy(site, locale)
        const category = site.primary_category ? categories[site.primary_category][locale] : sitesCopy[locale].uncategorized
        return <li key={site.public_id}>
          <Link className={styles.siteLink} to={entityPath('sites', site.public_id, site.slug, locale)} preload={false}>
            <SiteLogo className={styles.siteLogo} name={name} locale={language} src={site.logo_url} />
            <div className={styles.siteCopy}>
              <h3 lang={language}>{name}</h3>
              <p className={styles.category}>{category}</p>
              <SiteOperatingBadge status={site.operating_status} locale={locale} compact />
              {summary && <p lang={language} className={styles.summary}>{summary}</p>}
            </div>
          </Link>
        </li>
      })}
    </ul>
    {sites.length > 6 && <Button variant="secondary" type="button" className={styles.toggle} aria-controls="featured-site-list"
      aria-expanded={expanded} onClick={event => {
        const button = event.currentTarget
        const top = button.getBoundingClientRect().top
        setExpanded(!expanded)
        if (expanded) requestAnimationFrame(() => {
          // A keyboard user can collapse immediately, while the focused button is below the viewport.
          if (top < 0 || top + button.offsetHeight > window.innerHeight) button.scrollIntoView({ block: 'center' })
          else window.scrollBy(0, button.getBoundingClientRect().top - top)
        })
      }}>{labels[expanded ? 1 : 0]}<Chevron size={16} aria-hidden /></Button>}
  </section>
}
