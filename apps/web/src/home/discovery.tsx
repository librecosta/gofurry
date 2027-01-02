import { Link } from '@tanstack/react-router'
import { entityPath } from '../catalog/public-path'
import { displayCopy } from '../games/data'
import { localizedPath, type Locale } from '../locale-path'
import { SectionHeader } from '../main/ui/editorial'
import { SiteLogo } from '../navigation/cards'
import type { Card } from '../navigation/data'
import styles from './discovery.module.scss'

export function FeaturedSites({ locale, sites }: { locale: Locale; sites: Card[] }) {
  if (!sites.length) return null
  return <section aria-labelledby="featured-sites">
    <SectionHeader variant="compact" title={locale === 'zh' ? '精选网站' : 'Featured Sites'} id="featured-sites"
      action={{ label: locale === 'zh' ? '探索网站' : 'Explore sites', href: localizedPath('/sites', locale), internal: true }} />
    <ul id="featured-site-list" className={styles.siteList} role="list">
      {sites.map(site => {
        const { name, locale: language } = displayCopy(site, locale)
        return <li key={site.public_id}>
          <Link className={styles.siteLink} to={entityPath('sites', site.public_id, site.slug, locale)} preload={false}>
            <SiteLogo className={styles.siteLogo} name={name} locale={language} src={site.logo_url} />
            <span lang={language} title={name}>{name}</span>
          </Link>
        </li>
      })}
    </ul>
  </section>
}
