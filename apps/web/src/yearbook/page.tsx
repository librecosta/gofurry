import { notFound, redirect } from '@tanstack/react-router'
import { ArrowLeftIcon } from '@phosphor-icons/react/dist/ssr/ArrowLeft'
import { isPublicID } from '../catalog/detail-server'
import { entityPath } from '../catalog/public-path'
import { defaultLocale, localizedPath } from '../locale-path'
import type { Locale, Region } from '../locale-path'
import { validYear, yearbookPath } from './path'
import { houseAdvertisement } from '../home/advertisements'
import { InternalLink } from '../main/ui/actions'
import { Advertisement, advertisementFormats } from '../main/ui/linked-media'
import { Metadata, SectionHeader } from '../main/ui/editorial'
import { Breadcrumb } from '../main/ui/navigation'
import { readYearbook, type Snapshot } from './read'
import { yearbookCopy as copy } from './messages'
import { ArchiveContents, ArchiveCoverage, RecordedChanges, YearEndObservations, YearInReview, archiveDate } from './sections'
import styles from './yearbook.module.scss'

type Params = { language?: string; publicId: string; slug: string; year: string }
type Page = { state: 'unavailable'; locale: Locale } | {
  state: 'available'; snapshot: Snapshot; locale: Locale; region: Region; canonical?: string;
  alternatives: { locale: Locale; path: string; href: string }[]
}

export async function loadYearbook(params: Params, pathname: string, region: Region): Promise<Page> {
  const { language, publicId, year: rawYear } = params
  if (!/^\/(?:(?:en|zh)\/)?sites\/[^/]+\/[^/]+\/yearbook\/[0-9]{4}\/?$/.test(pathname) ||
    (language !== undefined && language !== 'en' && language !== 'zh') || !isPublicID(publicId) ||
    !/^[0-9]{4}$/.test(rawYear) || !validYear(Number(rawYear))) throw notFound()
  const locale = language ?? defaultLocale(region)
  const year = Number(rawYear)
  const result = await readYearbook({ data: { id: publicId, year, region } })
  if (result.state === 'missing') throw notFound()
  if (result.state === 'unavailable') return { state: 'unavailable', locale }
  const { snapshot, origin } = result
  const canonicalPath = yearbookPath(publicId, snapshot.slug, year, locale, region)
  if (pathname !== canonicalPath) throw redirect({ href: canonicalPath, statusCode: 301, headers: { 'Cache-Control': 'no-store' } })
  const alternatives = snapshot.document.names.map(name => {
    const path = yearbookPath(publicId, snapshot.slug, year, name.locale, region)
    return { locale: name.locale, path, href: new URL(path, origin).href }
  })
  return { state: 'available', snapshot, locale, region, alternatives, canonical: alternatives.find(a => a.locale === locale)?.href }
}

export function yearbookHeaders(data?: Page): Record<string, string> {
  return data?.state === 'available' && data.canonical
    ? { 'Cache-Control': 'public, max-age=0, must-revalidate' }
    : { 'Cache-Control': 'no-store', 'X-Robots-Tag': 'noindex' }
}

export function yearbookHead(data?: Page) {
  if (data?.state !== 'available') return { meta: [{ name: 'robots', content: 'noindex' }] }
  const { snapshot, locale } = data
  const name = snapshot.document.names.find(n => n.locale === locale)
  return {
    meta: name ? [{ title: copy[locale].title(name.name, snapshot.year) },
      { name: 'description', content: copy[locale].description(name.name, snapshot.year) }]
      : [{ title: copy[locale].yearbook(snapshot.year) }, { name: 'robots', content: 'noindex' }],
    links: [
      ...(data.canonical ? [{ rel: 'canonical', href: data.canonical }] : []),
      ...data.alternatives.map(a => ({ rel: 'alternate', hrefLang: a.locale, href: a.href })),
    ],
  }
}

export function MissingYearbook() {
  return <article className={styles.sheet}><h1>404</h1><p lang="zh">{copy.zh.missing}</p><p lang="en">{copy.en.missing}</p></article>
}

export function YearbookView({ data }: { data: Page }) {
  const m = copy[data.locale]
  if (data.state === 'unavailable') return <article className={styles.sheet}><h1>{m.unavailable}</h1></article>
  const { snapshot: y, locale, region } = data
  const d = y.document
  const through = y.edition === 'current' ? y.recorded_through : undefined
  const localized = d.names.find(n => n.locale === locale)
  const display = localized ?? d.names[0]
  const current = y.current_names.find(n => n.locale === locale)
  const dir = localizedPath('/sites/directory', locale, region)
  const profile = entityPath('sites', y.public_id, y.slug, locale, region)
  const wideAd = houseAdvertisement('wide', locale, region)
  const info = [
    [m.year, y.year],
    [m.from, archiveDate(d.coverage.recorded_from, locale)],
    [m.until, archiveDate(d.coverage.recorded_to, locale)],
    ...(y.edition === 'published' ? [[m.revision, y.revision]] :
      [[m.snapshotThrough, archiveDate(y.recorded_through, locale)]]),
  ] as const
  return <article className={styles.sheet}>
    <Breadcrumb label={m.breadcrumb} items={[
      { href: dir, label: m.directory, internal: true },
      { href: profile, label: current?.name ?? display.name, internal: true },
    ]} current={m.yearbook(y.year)} />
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
        <Advertisement format="compact" locale={locale} fallback={houseAdvertisement('compact', locale, region)}
          fallbackSource={{ media: '(768px <= width < 1024px)', srcSet: wideAd.src, ...advertisementFormats.wide }} />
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
