import type { PageContext } from '../catalog/public-origin.server'
import { withCampaign } from '../catalog/campaign'
import { notFound, redirect } from '@tanstack/react-router'
import { ArrowLeftIcon } from '@phosphor-icons/react/dist/ssr/ArrowLeft'
import { errorHead, excludedHead, pageTitle, websiteMetadata } from '../catalog/metadata'
import { isPublicID } from '../catalog/public-path'
import { entityPath } from '../catalog/public-path'
import { defaultLocale, localizedPath } from '../locale-path'
import type { Locale } from '../locale-path'
import { validYear, yearbookPath } from './path'
import { Placement } from '../advertising/placement'
import { useAdDelivery } from '../advertising/delivery'
import { InternalLink } from '../main/ui/actions'
import { Metadata, SectionHeader } from '../main/ui/editorial'
import { Breadcrumb } from '../main/ui/navigation'
import { readYearbook, type Snapshot } from './read'
import { yearbookCopy as copy } from './messages'
import { ArchiveContents, ArchiveCoverage, RecordedChanges, YearEndObservations, YearInReview, archiveDate } from './sections'
import styles from './yearbook.module.scss'

type Params = { language?: string; publicId: string; slug: string; year: string }
type Page = { state: 'unavailable'; locale: Locale } | (PageContext & { state: 'available'; snapshot: Snapshot; locale: Locale })

export async function loadYearbook(params: Params, pathname: string, search: string, signal?: AbortSignal): Promise<Page> {
  const { language, publicId, year: rawYear } = params
  if (!/^\/(?:(?:en|zh)\/)?sites\/[^/]+\/[^/]+\/yearbook\/[0-9]{4}\/?$/.test(pathname) ||
    (language !== undefined && language !== 'en' && language !== 'zh') || !isPublicID(publicId) ||
    !/^[0-9]{4}$/.test(rawYear) || !validYear(Number(rawYear))) throw notFound()
  const locale = language ?? defaultLocale()
  const year = Number(rawYear)
  const result = await readYearbook({ data: { id: publicId, year }, signal })
  if (result.state === 'missing') throw notFound()
  if (result.state === 'unavailable') return { state: 'unavailable', locale }
  const { snapshot } = result
  const canonicalPath = yearbookPath(publicId, snapshot.slug, year, locale)
  if (pathname !== canonicalPath) throw redirect({ href: withCampaign(canonicalPath, search), statusCode: 301, headers: { 'Cache-Control': 'no-store' } })
  return { ...result, locale }
}

export function yearbookHeaders(data?: Page): Record<string, string> {
  return data?.state === 'available' && data.snapshot.document.names.some(item => item.locale === data.locale)
    ? { 'Cache-Control': 'public, max-age=0, must-revalidate' }
    : { 'Cache-Control': 'no-store' }
}

function yearbookBreadcrumbs(snapshot: Snapshot, locale: Locale, name: string) {
  return [
    { label: copy[locale].directory, href: localizedPath('/sites/directory', locale), internal: true },
    { label: snapshot.current_names.find(n => n.locale === locale)?.name ?? name,
      href: entityPath('sites', snapshot.public_id, snapshot.slug, locale), internal: true },
  ]
}

export function yearbookHead(data?: Page) {
  if (!data) return {}
  if (data.state !== 'available') return errorHead(data.locale, data.state)
  const { snapshot, locale, origin } = data
  // Site archives, unlike the parent profiles, require anonymous discovery access.
  if (snapshot.content_rating !== 'sfw') return excludedHead(pageTitle(copy[locale].yearbook(snapshot.year)))
  const { public_id, slug, year, document } = snapshot
  const name = (document.names.find(n => n.locale === locale) ?? document.names[0]).name
  const url = new URL(yearbookPath(public_id, slug, year, locale), origin).href
  const m = copy[locale]
  return websiteMetadata({
    locale, url, languages: document.names.map(n => n.locale),
    title: pageTitle(name + ' - ' + m.yearbook(year)), description: m.description(name, year),
    keywords: [name, String(year), locale === 'zh' ? '网站年鉴' : 'site yearbook'],
    breadcrumbs: [...yearbookBreadcrumbs(snapshot, locale, name), { label: m.yearbook(year), href: url }],
  })
}

export function MissingYearbook() {
  return <article className={styles.sheet}><h1>404</h1><p lang="zh">{copy.zh.missing}</p><p lang="en">{copy.en.missing}</p></article>
}

export function YearbookView({ data }: { data: Page }) {
  const m = copy[data.locale]
  if (data.state === 'unavailable') return <article className={styles.sheet}><h1>{m.unavailable}</h1></article>
  const { snapshot: y, locale } = data
  const d = y.document
  const through = y.edition === 'current' ? y.recorded_through : undefined
  const localized = d.names.find(n => n.locale === locale)
  const display = localized ?? d.names[0]
  const current = y.current_names.find(n => n.locale === locale)
  const profile = entityPath('sites', y.public_id, y.slug, locale)
  const ads = useAdDelivery(locale, 'sites.yearbook')
  const info = [
    [m.year, y.year],
    [m.from, archiveDate(d.coverage.recorded_from, locale)],
    [m.until, archiveDate(d.coverage.recorded_to, locale)],
    ...(y.edition === 'published' ? [[m.revision, y.revision]] :
      [[m.snapshotThrough, archiveDate(y.recorded_through, locale)]]),
  ] as const
  return <article className={styles.sheet}>
    <Breadcrumb label={m.breadcrumb} items={yearbookBreadcrumbs(y, locale, display.name)} current={m.yearbook(y.year)} />
    <header className={styles.header}>
      <div className={styles.cover} aria-hidden><span>{m.cover}</span><strong>{y.year}</strong></div>
      <div className={styles.identity}>
        <h1 lang={display.locale}>{display.name}</h1>
        <p>{m.yearbook(y.year)}</p>
        <Metadata items={y.edition === 'current' ? [
          { text: m.inProgress }, { text: m.updated(archiveDate(y.updated_at, locale)), dateTime: y.updated_at },
        ] : [
          { text: `${m.published} ${archiveDate(y.published_at, locale)}`, dateTime: y.published_at },
          { text: `${m.revision} ${y.revision}` },
        ]} />
        {!localized && <Metadata items={[{ text: m.untranslated }]} />}
        {current && current.name !== display.name && <Metadata items={[{ text: `${m.currentName} · ${current.name}` }]} />}
      </div>
      <InternalLink className={styles.back} to={profile}><ArrowLeftIcon size={14} aria-hidden />{m.back}</InternalLink>
    </header>

    <div className={styles.columns}>
      <div className={styles.ad}>
        <Placement items={ads} placement="sites.yearbook" format="compact" tablet locale={locale} />
      </div>
      <ArchiveContents locale={locale} current={Boolean(through)} />
      <div className={styles.body}>
        <YearInReview document={d} locale={locale} current={Boolean(through)} />
        <ArchiveCoverage data={d.coverage} locale={locale} year={y.year} through={through} />
        <RecordedChanges document={d} locale={locale} />
        <YearEndObservations document={d} locale={locale} current={Boolean(through)} />
      </div>
      <aside className={styles.context}>
        <section aria-labelledby="archive-info-heading">
          <SectionHeader id="archive-info-heading" title={m.archive} variant="compact" />
          <dl>{info.map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}</dl>
        </section>
        <section id="about-this-archive" tabIndex={-1} aria-labelledby="archive-about-heading">
          <SectionHeader id="archive-about-heading" title={m.about} variant="compact" />
          <p className={styles.note}>{m.aboutText}</p>
          {through && <p className={styles.note}>{m.weekly}</p>}
        </section>
      </aside>
    </div>
  </article>
}
