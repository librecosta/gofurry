import { MediaFrame } from '../main/ui/media-frame'
import { RestrictedContent } from '../main/content-access'
import { RestrictedActions } from '../main/content-context'
import { useRef, useState, type MouseEventHandler, type ReactNode } from 'react'
import { useDetailReviews, useReviewTab } from '../main/community/detail-reviews'
import { Contributors } from '../main/community/reviews'
import { Tabs } from '../main/ui/navigation'
import { Link, useLocation, useNavigate, useRouter } from '@tanstack/react-router'
import { Placement } from '../advertising/placement'
import { useAdDelivery } from '../advertising/delivery'
import type { Locale } from '../locale-path'
import { Button, Link as ExternalLink } from '../main/ui/actions'
import { DescriptionList, Tag } from '../main/ui/data-display'
import { Metadata, SectionHeader } from '../main/ui/editorial'
import { ErrorState } from '../main/ui/feedback'
import { Prose } from '../main/ui/reading'
import { addedDate, categoryLabel, localization, SiteLogo } from '../navigation/cards'
import { directoryHref, emptyCriteria, type Card, type CategoryCode } from '../navigation/data'
import { siteLanguageName } from '../navigation/site-language'
import { SiteOperatingBadge } from '../navigation/site-operating'
import { SiteAccessConditions, SiteOfficialLinks, siteInformationCopy } from './site-information'
import { categories, copy as navigationCopy } from '../navigation/messages'
import { categoryPalettes, tagPalettes } from '../navigation/palettes'
import { InteractionDwell, siteOutbound } from '../navigation/site-interactions'
import type { DetailPageData } from './detail'
import { entityPath } from './public-path'
import type { SiteProfileData } from './site-profile-data'
import { siteProfileCopy as copy } from './site-profile-messages'
import { SiteIdentity, SiteStatistics, SiteTechnologyOverview, SiteYearbooks } from './site-profile-sections'
import styles from './site-profile.module.scss'

type Context = { locale: Locale }

export function SiteProfile({ data }: { data: DetailPageData }) {
  const { locale } = data
  const m = copy[locale]
  const router = useRouter()
  const navigate = useNavigate()
  const reviews = new URLSearchParams(useLocation().searchStr).get('tab') === 'reviews'
  const [failedCover, setFailedCover] = useState<string>()
  const ads = useAdDelivery(locale, data.state === 'unavailable' ? '' : 'sites.profile')
  const tabs = useRef<HTMLDivElement>(null)
  const site = data.state === 'unavailable' ? undefined : data.detail
  const current = site?.localizations.find(item => item.locale === locale) ?? site?.localizations[0]
  const reviewSearch = useReviewTab(site?.public_id)
  const changeTab = (tab: string) => {
    const saved = reviewSearch(tab)
    void navigate({ to: '.', search: previous => ({
      ...previous, tab: tab === 'reviews' ? 'reviews' : undefined, ...saved,
    }), hash: '', resetScroll: false })
  }
  const community = useDetailReviews(site && !site.restricted ? {
    kind: 'site', id: site.public_id, name: current?.name ?? site.public_id, slug: site.slug, image: site.logo,
  } : undefined, reviews, () => {
    if (!reviews) changeTab('reviews')
    tabs.current?.scrollIntoView({ block: 'start' })
  })
  if (data.state === 'unavailable') {
    return <ErrorState heading="h1" title={m.unavailable} action={<Button variant="secondary"
      onClick={() => void router.invalidate()}>{navigationCopy[locale].retry}</Button>} />
  }

  const { detail } = data
  const display = current!
  const primary = detail.addresses.find(address => address.kind === 'primary')?.url
  const outbound = detail.interactions ? (event: Parameters<typeof siteOutbound>[1]) => siteOutbound(detail.public_id, event) : undefined
  const cover = detail.visitAllowed && detail.cover !== failedCover ? detail.cover : undefined
  const body = display.body?.trim()

  const information = <RestrictedActions value={!!detail.restricted}>
    <SiteInformation site={detail} locale={locale} outbound={outbound} />
  </RestrictedActions>

  return <article className={styles.profile}>
    {detail.interactions && <InteractionDwell publicID={detail.public_id} />}
    <RestrictedActions value={!!detail.restricted}>
      <SiteIdentity summary={community.summary} correction={community.correction} display={display} locale={locale} logo={detail.logo} category={detail.primaryCategory} primary={primary}
        status={detail.operatingStatus} effectiveOn={detail.operatingEffectiveOn} visitAllowed={detail.visitAllowed} outbound={outbound} />
    </RestrictedActions>
    <div className={styles.columns} ref={tabs}>
      <Tabs.Root className={styles.tabs} value={reviews ? 'reviews' : 'overview'}
        onValueChange={changeTab}>
        <Tabs.List aria-label={display.name}>
          <Tabs.Tab value="overview">{locale === 'zh' ? '概览' : 'Overview'}</Tabs.Tab>
          <Tabs.Tab value="reviews">{locale === 'zh' ? '评价' : 'Reviews'}</Tabs.Tab>
        </Tabs.List>
        <Tabs.Panel value="overview" className={styles.editorial}>
          {body && <section aria-labelledby="site-about">
            <SectionHeader id="site-about" title={m.about} variant="compact" />
            <Prose width="available" className={styles.about} lang={display.locale}>
              {body.split(/\n\s*\n/).map((paragraph, index) => <p key={index}>{paragraph}</p>)}
            </Prose>
          </section>}
          <SiteTechnologyOverview facts={detail.technology} locale={locale} historical={detail.operatingStatus === 'closed'} />
          {detail.related.length > 0 && <RelatedSites sites={detail.related} locale={locale} />}
        </Tabs.Panel>
        <Tabs.Panel value="reviews">
          {detail.restricted ? <RestrictedContent locale={locale} /> : community.panel}
        </Tabs.Panel>
      </Tabs.Root>
      <aside className={styles.sidebar}>
        {cover && <MediaFrame ratio="landscape" src={cover} loading="lazy" alt="" onImageError={() => setFailedCover(cover)} />}
        {!cover && information}
        <Placement items={ads} placement="sites.profile" format="compact" tablet locale={locale} />
        {cover && information}
        {detail.stats && <SiteStatistics stats={detail.stats} locale={locale} />}
        <SiteYearbooks years={detail.yearbooks} publicID={detail.public_id} slug={detail.slug} locale={locale} />
        {!detail.restricted && <Contributors kind="site" target={detail.public_id} />}
      </aside>
    </div>
  </article>
}

function SiteInformation({ site, locale, outbound }: Context & {
  site: SiteProfileData; outbound?: MouseEventHandler<HTMLAnchorElement>
}) {
  const m = copy[locale], channel = navigationCopy[locale]
  const information = siteInformationCopy[locale]
  const route = directoryHref(locale)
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
    {site.supportedLanguages.map(code => <Link key={code} to={directoryHref(locale, { ...emptyCriteria, languages: [code] })}>
      <Tag>{siteLanguageName(code, locale)}</Tag>
    </Link>)}
  </div> })
  if (site.access && (site.access.content !== 'unknown' || !['unknown', 'not_applicable'].includes(site.access.registration))) {
    items.push({ label: information.access, value: <SiteAccessConditions access={site.access} locale={locale} /> })
  }
  if (site.officialLinks.length) items.push({ label: information.links, value: <SiteOfficialLinks links={site.officialLinks} locale={locale} /> })
  if (listed) items.push({ label: m.added, value: <time dateTime={site.firstPublishedAt}>{listed}</time> })
  if (alternates.length > 0) items.push({ label: m.alternates, value: <ul className={styles.alternates}>
    {alternates.map(({ url }) => <li key={url}>{site.visitAllowed
      ? <ExternalLink href={url} variant="external" target="_blank" referrerPolicy="strict-origin"
        aria-description={channel.newTab} onClick={outbound} onAuxClick={outbound}>{url}</ExternalLink>
      : url}</li>)}
  </ul> })
  if (!items.length) return null
  return <section aria-labelledby="site-information">
    <SectionHeader id="site-information" title={m.information} variant="compact" />
    <DescriptionList items={items} layout="stacked" size="compact" />
  </section>
}

function RelatedSites({ sites, locale }: Context & { sites: Card[] }) {
  return <section className={styles.related} aria-labelledby="site-related">
    <SectionHeader id="site-related" title={copy[locale].related} variant="compact" />
    <ul>{sites.map(site => {
      const display = localization(site, locale)
      return <li key={site.public_id}>
        <Link className={styles.relatedLink} to={entityPath('sites', site.public_id, site.slug, locale)} preload={false}>
          <SiteLogo className={styles.relatedLogo} src={site.logo_url} name={display.name} locale={display.locale} />
          <div><strong lang={display.locale}>{display.name}</strong><Metadata items={[{ text: categoryLabel(site, locale) }]} />
            <SiteOperatingBadge status={site.operating_status} locale={locale} /></div>
        </Link>
      </li>
    })}</ul>
  </section>
}
