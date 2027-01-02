import { createLink } from '@tanstack/react-router'
import { ArrowLeftIcon } from '@phosphor-icons/react/dist/ssr/ArrowLeft'
import { entityPath } from '../catalog/public-path'
import { SitePromotion } from '../navigation/site-promotion'
import { ButtonLink } from '../main/ui/actions'
import { Metadata, SectionHeader } from '../main/ui/editorial'
import { Breadcrumb } from '../main/ui/navigation'
import { yearbookCopy as copy } from './messages'
import { ArchiveContents, ArchiveCoverage, RecordedChanges, YearEndObservations, YearInReview, archiveDate } from './sections'
import styles from './yearbook.module.scss'
import { yearbookBreadcrumbs, type Page } from './load'

const BackLink = createLink(ButtonLink)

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
      <div className={styles.cover} aria-hidden><strong>{y.year}</strong></div>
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
      <BackLink variant="ghost" size="compact" className={styles.back} to={profile}><ArrowLeftIcon size={14} aria-hidden />{m.back}</BackLink>
    </header>

    <div className={styles.columns}>
      <ArchiveContents locale={locale} current={Boolean(through)} />
      <div className={styles.body}>
        <SitePromotion locale={locale} placement="sites.yearbook" />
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
