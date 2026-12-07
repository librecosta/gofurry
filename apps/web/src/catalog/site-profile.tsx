import type { MouseEventHandler, ReactNode } from 'react'
import { Link, useRouter } from '@tanstack/react-router'
import { houseAdvertisement } from '../home/advertisements'
import type { Locale, Region } from '../locale-path'
import { Button, Link as ExternalLink } from '../main/ui/actions'
import { DescriptionList, Tag } from '../main/ui/data-display'
import { Metadata, SectionHeader } from '../main/ui/editorial'
import { ErrorState } from '../main/ui/feedback'
import { Advertisement, advertisementFormats } from '../main/ui/linked-media'
import { Prose } from '../main/ui/reading'
import { addedDate, categoryLabel, localization, SiteLogo } from '../navigation/cards'
import { directoryHref, emptyCriteria, type Card, type CategoryCode } from '../navigation/data'
import { siteLanguageName } from '../navigation/site-language'
import { SiteOperatingBadge } from '../navigation/site-operating'
import { SiteAccessConditions, SiteOfficialLinks, siteInformationCopy } from './site-information'
import { categories, copy as navigationCopy } from '../navigation/messages'
import { categoryPalettes, tagPalettes } from '../navigation/palettes'
import { SiteDwell, siteOutbound } from '../navigation/site-interactions'
import type { DetailPageData } from './detail'
import { entityPath } from './public-path'
import type { SiteProfileData } from './site-profile-data'
import { siteProfileCopy as copy } from './site-profile-messages'
import { SiteIdentity, SiteStatistics, SiteTechnologyOverview, SiteYearbooks } from './site-profile-sections'
import styles from './site-profile.module.scss'

type Context = { locale: Locale; region: Region }

export function SiteProfile({ data }: { data: DetailPageData }) {
  const { locale, region } = data
  const m = copy[locale]
  const router = useRouter()
  if (data.state === 'unavailable' || data.detail.kind !== 'sites') {
    return <ErrorState heading="h1" title={m.unavailable} action={<Button variant="secondary"
      onClick={() => void router.invalidate()}>{navigationCopy[locale].retry}</Button>} />
  }

  const { detail } = data
  const display = detail.localizations.find(item => item.locale === locale) ?? detail.localizations[0]!
  const primary = detail.addresses.find(address => address.kind === 'primary')?.url
  const outbound = detail.interactions ? (event: Parameters<typeof siteOutbound>[1]) => siteOutbound(detail.public_id, event) : undefined
  const wideAd = houseAdvertisement('wide', locale, region)
  const body = display.body?.trim()

  return <article className={styles.profile}>
    {detail.interactions && <SiteDwell publicID={detail.public_id} />}
    <SiteIdentity display={display} locale={locale} region={region} logo={detail.logo} category={detail.primaryCategory} primary={primary}
      status={detail.operatingStatus} effectiveOn={detail.operatingEffectiveOn} visitAllowed={detail.visitAllowed} outbound={outbound} />
    <div className={styles.columns}>
      <div className={styles.ad}>
        <Advertisement format="compact" locale={locale} fallback={houseAdvertisement('compact', locale, region)}
          fallbackSource={{ media: '(768px <= width < 1024px)', srcSet: wideAd.src, ...advertisementFormats.wide }} />
      </div>
      {(body || detail.technology.length > 0 || detail.related.length > 0) && <div className={styles.editorial}>
        {body && <section aria-labelledby="site-about">
          <SectionHeader id="site-about" title={m.about} variant="compact" />
          <Prose width="available" className={styles.about} lang={display.locale}>
            {body.split(/\n\s*\n/).map((paragraph, index) => <p key={index}>{paragraph}</p>)}
          </Prose>
        </section>}
        <SiteTechnologyOverview facts={detail.technology} locale={locale} historical={detail.operatingStatus === 'closed'} />
        {detail.related.length > 0 && <RelatedSites sites={detail.related} locale={locale} region={region} />}
      </div>}
      <aside className={styles.sidebar}>
        <SiteInformation site={detail} locale={locale} region={region} outbound={outbound}
          accessNote={display.access_note || detail.localizations.find(text => text.access_note)?.access_note} />
        {detail.stats && <SiteStatistics stats={detail.stats} locale={locale} />}
        <SiteYearbooks years={detail.yearbooks} publicID={detail.public_id} slug={detail.slug} locale={locale} region={region} />
      </aside>
    </div>
  </article>
}

function SiteInformation({ site, locale, region, outbound, accessNote }: Context & {
  site: SiteProfileData; outbound?: MouseEventHandler<HTMLAnchorElement>; accessNote?: string
}) {
  const m = copy[locale], channel = navigationCopy[locale]
  const information = siteInformationCopy[locale]
  const route = directoryHref(locale, region)
  const categoryLink = (code: CategoryCode) => <Link key={code} to={route} search={{ category: code }}>
    <Tag palette={categoryPalettes[code]}>{categories[code][locale]}</Tag>
  </Link>
  const alternates = site.addresses.filter(address => address.kind === 'alternate')
  const listed = addedDate(site.firstPublishedAt ?? null, locale)
  const items: { label: string; value: ReactNode }[] = []
  if (site.primaryCategory) items.push({ label: m.primary, value: <div className={styles.taxonomy}>{categoryLink(site.primaryCategory)}</div> })
  if (site.secondaryCategories.length) items.push({ label: m.secondary, value: <div className={styles.taxonomy}>
    {site.secondaryCategories.map(categoryLink)}
  </div> })
  if (site.tags.length) items.push({ label: channel.tags, value: <div className={styles.taxonomy}>
    {site.tags.map(tag => <Link key={tag.code} to={route} search={{ tags: tag.code }}><Tag palette={tagPalettes[tag.code]}>{tag[locale]}</Tag></Link>)}
  </div> })
  if (site.supportedLanguages.length) items.push({ label: information.languages, value: <div className={styles.taxonomy}>
    {site.supportedLanguages.map(code => <Link key={code} to={directoryHref(locale, region, { ...emptyCriteria, languages: [code] })}>
      <Tag>{siteLanguageName(code, locale)}</Tag>
    </Link>)}
  </div> })
  if (accessNote || site.access && (site.access.content !== 'unknown' || site.access.paid || !['unknown', 'not_applicable'].includes(site.access.registration))) {
    items.push({ label: information.access, value: <SiteAccessConditions access={site.access} note={accessNote} locale={locale} /> })
  }
  if (site.officialLinks.length) items.push({ label: information.links, value: <SiteOfficialLinks links={site.officialLinks} locale={locale} /> })
  if (listed) items.push({ label: m.added, value: <time dateTime={site.firstPublishedAt}>{listed}</time> })
  if (alternates.length > 0) items.push({ label: m.alternates, value: <ul className={styles.alternates}>
    {alternates.map(({ url }) => <li key={url}>{site.visitAllowed
      ? <ExternalLink href={url} variant="external" target="_blank" rel="noopener noreferrer"
        aria-description={channel.newTab} onClick={outbound} onAuxClick={outbound}>{url}</ExternalLink>
      : url}</li>)}
  </ul> })
  if (!items.length) return null
  return <section aria-labelledby="site-information">
    <SectionHeader id="site-information" title={m.information} variant="compact" />
    <DescriptionList items={items} layout="stacked" size="compact" />
  </section>
}

function RelatedSites({ sites, locale, region }: Context & { sites: Card[] }) {
  return <section className={styles.related} aria-labelledby="site-related">
    <SectionHeader id="site-related" title={copy[locale].related} variant="compact" />
    <ul>{sites.map(site => {
      const display = localization(site, locale)
      return <li key={site.public_id}>
        <Link className={styles.relatedLink} to={entityPath('sites', site.public_id, site.slug, locale, region)} preload={false}>
          <SiteLogo className={styles.relatedLogo} src={site.logo_url} name={display.name} locale={display.locale} />
          <div><strong lang={display.locale}>{display.name}</strong><Metadata items={[{ text: categoryLabel(site, locale) }]} />
            <SiteOperatingBadge status={site.operating_status} locale={locale} /></div>
        </Link>
      </li>
    })}</ul>
  </section>
}
