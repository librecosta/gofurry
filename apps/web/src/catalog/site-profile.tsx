import { MediaFrame } from '../main/ui/media-frame'
import { RestrictedContent } from '../main/content-access'
import { RestrictedActions } from '../main/content-context'
import { useEffect, useLayoutEffect, useRef, useState, type MouseEventHandler, type ReactNode } from 'react'
import { useDetailReviews } from '../main/community/detail-reviews'
import { Contributors } from '../main/community/reviews'
import { ImageViewer } from '../main/ui/image-viewer'
import { Link, useLocation, useRouter } from '@tanstack/react-router'
import { useSitePromotion } from '../navigation/site-promotion'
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
import { entityPath, isPublicID } from './public-path'
import type { SiteProfileData } from './site-profile-data'
import { siteProfileCopy as copy } from './site-profile-messages'
import { SiteIdentity, SiteStatistics, SiteTechnologyOverview, SiteYearbooks } from './site-profile-sections'
import styles from './site-profile.module.scss'

type Context = { locale: Locale }

export function SiteProfile({ data }: { data: DetailPageData }) {
  const { locale } = data
  const router = useRouter()
  if (data.state === 'unavailable') {
    return <ErrorState heading="h1" title={copy[locale].unavailable} action={<Button variant="secondary"
      onClick={() => void router.invalidate()}>{navigationCopy[locale].retry}</Button>} />
  }
  return <PublishedSite key={data.detail.public_id} data={data} />
}

function PublishedSite({ data }: { data: Extract<DetailPageData, { state: 'published' }> }) {
  const { detail, locale } = data
  const m = copy[locale]
  const display = detail.localizations.find(item => item.locale === locale) ?? detail.localizations[0]!
  const reviews = useRef<HTMLElement>(null)
  const location = useLocation()
  const params = new URLSearchParams(location.searchStr)
  const focused = isPublicID(params.get('review') ?? '')
  const linked = params.get('tab') === 'reviews'
  const [open, setOpen] = useState(linked || focused || params.has('attitude') || params.has('sort'))
  const [jump, setJump] = useState(open && !focused)
  const community = useDetailReviews(detail.restricted ? undefined : {
    kind: 'site', id: detail.public_id, name: display.name, slug: detail.slug, image: detail.logo,
  }, open, () => {
    setJump(true)
    setOpen(true)
    reviews.current?.focus({ preventScroll: true })
    reviews.current?.scrollIntoView({ block: 'start' })
  })

  // A fragment is only available in the browser. Keep the initial HTML identical to SSR.
  useLayoutEffect(() => {
    if (focused || linked || location.hash === 'reviews') {
      setOpen(true)
      setJump(!focused)
    }
  }, [linked, focused, location.hash])

  useEffect(() => {
    if (open || !reviews.current || detail.restricted) return
    if (!window.IntersectionObserver) {
      setOpen(true)
      return
    }
    const observer = new IntersectionObserver(entries => {
      if (entries.some(entry => entry.isIntersecting)) setOpen(true)
    }, { rootMargin: '200px 0px' })
    observer.observe(reviews.current)
    return () => observer.disconnect()
  }, [open, detail.restricted])

  useEffect(() => {
    if (!jump || (!community.ready && !detail.restricted)) return
    const frame = requestAnimationFrame(() => {
      reviews.current?.scrollIntoView({ block: 'start' })
      setJump(false)
    })
    return () => cancelAnimationFrame(frame)
  }, [jump, community.ready, detail.restricted])

  const primary = detail.addresses.find(address => address.kind === 'primary')?.url
  const outbound = detail.interactions ? (event: Parameters<typeof siteOutbound>[1]) => siteOutbound(detail.public_id, event) : undefined
  const cover = detail.visitAllowed ? detail.cover : undefined
  // Keep the feed and its scroll observer mounted when the columns collapse.
  const [stacked, setStacked] = useState(false)
  useLayoutEffect(() => {
    const query = window.matchMedia('(width < 1024px)')
    const update = () => setStacked(query.matches)
    update()
    query.addEventListener('change', update)
    return () => query.removeEventListener('change', update)
  }, [])
  const promotion = useSitePromotion(locale, 'sites.profile')
  const body = display.body?.trim()
  const about = body && <section className={styles.introduction} aria-labelledby="site-about">
    <SectionHeader id="site-about" title={m.about} variant="compact" />
    <Prose width="available" className={styles.about} lang={display.locale}>
      {body.split(/\n\s*\n/).map((paragraph, index) => <p key={index}>{paragraph}</p>)}
    </Prose>
  </section>

  return <article className={styles.profile}>
    {detail.interactions && <InteractionDwell publicID={detail.public_id} />}
    <RestrictedActions value={!!detail.restricted}>
      <SiteIdentity summary={community.summary} correction={community.correction} display={display} locale={locale} logo={detail.logo} category={detail.primaryCategory} primary={primary}
        status={detail.operatingStatus} effectiveOn={detail.operatingEffectiveOn} visitAllowed={detail.visitAllowed} outbound={outbound} />
    </RestrictedActions>
    <div className={styles.columns}>
      <aside className={styles.sidebar}>
        {cover && <SiteScreenshot key={cover} src={cover} locale={locale} />}
        {stacked && about}
        {!stacked && promotion}
        <div className={styles.information}>
          <RestrictedActions value={!!detail.restricted}>
            <SiteInformation site={detail} locale={locale} outbound={outbound} />
          </RestrictedActions>
          {detail.stats && <SiteStatistics stats={detail.stats} locale={locale} />}
          <SiteYearbooks years={detail.yearbooks} publicID={detail.public_id} slug={detail.slug} locale={locale} />
          {!detail.restricted && <Contributors kind="site" target={detail.public_id} />}
        </div>
      </aside>
      <div className={styles.editorial}>
        {!stacked && about}
        <SiteTechnologyOverview facts={detail.technology} locale={locale} historical={detail.operatingStatus === 'closed'} />
        {detail.related.length > 0 && <RelatedSites sites={detail.related} locale={locale} />}
        {stacked && promotion}
        <section ref={reviews} id="reviews" tabIndex={-1} className={styles.reviews} aria-labelledby="site-reviews">
          <SectionHeader id="site-reviews" title={locale === 'zh' ? '用户评价' : 'User reviews'} variant="compact" />
          {detail.restricted ? <RestrictedContent locale={locale} /> : community.panel}
        </section>
      </div>
    </div>
  </article>
}

function SiteScreenshot({ src, locale }: Context & { src: string }) {
  const [failed, setFailed] = useState(false)
  const [open, setOpen] = useState(false)
  const [error, setError] = useState(false)
  const [attempt, retry] = useState(0)
  if (failed) return null
  const label = locale === 'zh' ? '查看网站截图' : 'View site screenshot'
  return <>
    <button type="button" className={styles.screenshot} aria-label={label} onClick={() => setOpen(true)}>
      <MediaFrame ratio="landscape" fit="contain" src={src} loading="lazy" alt="" onImageError={() => setFailed(true)} />
    </button>
    {open && <ImageViewer key={attempt} src={src} alt={label} index={0} count={1} onSelect={() => {}}
      onClose={() => { setOpen(false); setError(false) }} error={error} onError={() => setError(true)}
      retry={() => { setError(false); retry(value => value + 1) }} />}
  </>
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
  if (site.officialLinks.length) items.push({ label: information.links, value: <SiteOfficialLinks links={site.officialLinks} locale={locale} variant="footer" /> })
  if (listed) items.push({ label: m.added, value: <time dateTime={site.firstPublishedAt}>{listed}</time> })
  if (alternates.length > 0) items.push({ label: m.alternates, value: <ul className={styles.alternates}>
    {alternates.map(({ url }) => <li key={url}>{site.visitAllowed
      ? <ExternalLink href={url} variant="footer" externalIcon target="_blank" referrerPolicy="strict-origin"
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
          <div><strong lang={display.locale} title={display.name}>{display.name}</strong><Metadata items={[{ text: categoryLabel(site, locale) }]} />
            <SiteOperatingBadge status={site.operating_status} locale={locale} /></div>
        </Link>
      </li>
    })}</ul>
  </section>
}
