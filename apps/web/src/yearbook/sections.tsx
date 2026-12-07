import { useEffect, useState, type ReactNode } from 'react'
import { CaretDownIcon } from '@phosphor-icons/react/dist/ssr/CaretDown'
import type { Locale } from '../locale-path'
import { CoverageCalendar, Timeline } from '../main/ui/archive'
import { DescriptionList, Metric, Table, Tag } from '../main/ui/data-display'
import type { CategoricalPalette } from '../main/ui/categorical-colors'
import { Metadata, SectionHeader } from '../main/ui/editorial'
import type { Coverage, Fact, FactKind, Snapshot } from './read'
import { yearbookCopy as copy } from './messages'
import styles from './yearbook.module.scss'

const sections = [
  ['year-in-review', 'review'], ['observation-coverage', 'coverage'], ['recorded-changes', 'timeline'],
  ['year-end-observations', 'end'], ['about-this-archive', 'about'],
] as const

const colors: Record<FactKind, CategoricalPalette> = {
  technology: 'blue', domain: 'amber', http: 'indigo', dns: 'violet', tls: 'teal', rdap: 'olive',
}
const technologyNames: Record<string, string> = {
  cloudflare: 'Cloudflare', cloudfront: 'Amazon CloudFront', fastly: 'Fastly', wordpress: 'WordPress',
  discourse: 'Discourse', nginx: 'NGINX', apache: 'Apache', caddy: 'Caddy', astro: 'Astro',
  nextjs: 'Next.js', nuxt: 'Nuxt', laravel: 'Laravel', drupal: 'Drupal', joomla: 'Joomla',
  xenforo: 'XenForo', mediawiki: 'MediaWiki', phpbb: 'phpBB', ghost: 'Ghost',
}

export function archiveDate(value: string, locale: Locale, short = false) {
  return new Intl.DateTimeFormat(locale === 'zh' ? 'zh-CN' : 'en-GB', {
    month: 'short', day: 'numeric', year: short ? undefined : 'numeric', timeZone: 'UTC',
  }).format(new Date(value))
}

function changeValue(fact: Fact) {
  if (fact.kind === 'technology') return technologyNames[fact.value] ?? fact.value
  return fact.value
}

function ArchiveDisclosure({ label, children }: { label: string; children: ReactNode }) {
  return <details className={styles.disclosure}>
    <summary>{label}<CaretDownIcon size={12} aria-hidden /></summary>
    <div className={styles.disclosureBody}>{children}</div>
  </details>
}

export function YearInReview({ document: d, locale }: { document: Snapshot['document']; locale: Locale }) {
  const m = copy[locale]
  return <section id="year-in-review" tabIndex={-1} aria-labelledby="archive-review-heading">
    <SectionHeader id="archive-review-heading" title={m.review} />
    <div className={styles.metrics}>
      <Metric label={m.days} value={`${d.coverage.days} / ${d.coverage.period_days}`} />
      <Metric label={m.timeline} value={d.timeline.length + d.timeline_omitted} />
      <Metric label={m.end} value={d.year_end.length + d.year_end_omitted} />
    </div>
    <Metadata items={[
      { text: `${archiveDate(d.coverage.recorded_from, locale)} – ${archiveDate(d.coverage.recorded_to, locale)} UTC` },
      ...(d.coverage.partial_year ? [{ text: m.partial }] : []),
    ]} />
  </section>
}

export function ArchiveCoverage({ data, locale, year }: { data: Coverage; locale: Locale; year: number }) {
  const m = copy[locale]
  return <section id="observation-coverage" tabIndex={-1} aria-labelledby="archive-coverage-heading">
    <div className={styles.headingWithDate}>
      <SectionHeader id="archive-coverage-heading" title={m.coverage} />
      <Metadata items={[{ text: `${archiveDate(`${year}-01-01`, locale, true)} – ${archiveDate(`${year}-12-31`, locale)} UTC` }]} />
    </div>
    <CoverageCalendar key={year} year={year} months={data.months} locale={locale} />
    <div className={styles.coverageDetails}>
      <ArchiveDisclosure label={m.details}>
        <div className={styles.coverageLists}>
          <div><h3>{m.unknown}</h3>{data.unknown.length
            ? <ul>{data.unknown.map(range => <li key={range.from}>{range.from}{range.to !== range.from && ` – ${range.to}`}</li>)}</ul>
            : <p>{m.noGaps}</p>}
          </div>
          {data.sources.length > 0 && <div><h3>{m.sources}</h3>
            <ul>{data.sources.map(source => <li key={source.host + ':' + source.capability}>
              {[source.host, source.capability, ...(source.regions?.map(region => region.toUpperCase()) ?? []), m.scopeCount(source.scopes)].join(' · ')}
            </li>)}</ul>
            {data.sources_omitted > 0 && <p>{m.more(data.sources_omitted)}</p>}
          </div>}
        </div>
      </ArchiveDisclosure>
    </div>
  </section>
}

function Evidence({ fact, locale, change = false }: { fact: Fact; locale: Locale; change?: boolean }) {
  const m = copy[locale]
  const isAddress = fact.kind === 'domain'
  const utc = (value: string) => <time dateTime={value}>{value.replace('T', ' ').replace('Z', ' UTC')}</time>
  return <ArchiveDisclosure label={m.evidence}>
    <DescriptionList layout="stacked" size="compact" items={[
      { label: m.provenance, value: isAddress ? fact.host : `${fact.host} · ${fact.capability} · ${fact.vantage.toUpperCase()}` },
      { label: change ? m.detected : m.firstDetected, value: utc(fact.detected) },
      ...(!change ? [{ label: m.observed, value: utc(fact.observed) }] : []),
      { label: m.ruleset, value: fact.ruleset },
      { label: m.result, value: isAddress ? m.addressHistory : [m.confidence[fact.confidence], ...(fact.signals ?? [])].join(' · ') },
      { label: m.ref, value: <code>{fact.reference}</code> },
    ]} />
  </ArchiveDisclosure>
}

export function RecordedChanges({ document: d, locale }: { document: Snapshot['document']; locale: Locale }) {
  const m = copy[locale]
  return <section id="recorded-changes" tabIndex={-1} aria-labelledby="archive-changes-heading">
    <SectionHeader id="archive-changes-heading" title={m.timeline} />
    {d.timeline.length > 0 ? <Timeline entries={d.timeline.map(fact => ({
      id: fact.reference, dateTime: fact.detected, date: archiveDate(fact.detected, locale, true),
      category: { label: fact.kind === 'dns' ? 'DNS' : fact.kind === 'tls' ? 'TLS' : fact.kind === 'http' ? 'HTTP' : m.labels[fact.kind],
        palette: colors[fact.kind] },
      title: m.changes[fact.kind](changeValue(fact)),
      summary: <>
        {fact.previous && <p className={styles.changeValues}><span aria-label={m.before}>{fact.previous}</span>
          <span aria-hidden>→</span><span aria-label={m.after}>{fact.value}</span>
        </p>}
        <Metadata items={[{ text: fact.host }, { text: fact.kind === 'domain' ? m.addressHistory : m.confidence[fact.confidence] }]} />
      </>,
      evidence: <Evidence fact={fact} locale={locale} change />,
    }))} /> : <p className={styles.note}>{m.noChanges}</p>}
    {d.timeline_omitted > 0 && <p className={styles.note}>{m.more(d.timeline_omitted)}</p>}
  </section>
}

export function YearEndObservations({ document: d, locale }: { document: Snapshot['document']; locale: Locale }) {
  const m = copy[locale]
  return <section id="year-end-observations" tabIndex={-1} aria-labelledby="archive-end-heading">
    <SectionHeader id="archive-end-heading" title={m.end} />
    {d.year_end.length > 0 ? <div className={styles.endTable}><Table caption={m.end} size="compact" variant="striped" minInlineSize="32rem">
      <thead><tr><th scope="col">{m.type}</th><th scope="col">{m.result}</th><th scope="col">{m.observed}</th><th scope="col">{m.evidence}</th></tr></thead>
      <tbody>{d.year_end.map(fact => <tr key={fact.reference}>
        <th scope="row">{m.labels[fact.kind]}{fact.dimension && fact.kind === 'dns' && ` · ${fact.dimension}`}</th>
        <td>{fact.kind === 'technology' ? <Tag palette={colors.technology}>{changeValue(fact)}</Tag>
          : fact.kind === 'dns' || fact.kind === 'tls' ? <code>{changeValue(fact)}</code> : changeValue(fact)}
          <Metadata items={[{ text: fact.host }, { text: fact.vantage.toUpperCase() }]} />
        </td>
        <td className={styles.tableDate}><time dateTime={fact.observed}>{archiveDate(fact.observed, locale)}</time></td>
        <td><Evidence fact={fact} locale={locale} /></td>
      </tr>)}</tbody>
    </Table></div> : <p className={styles.note}>{m.noEnd}</p>}
    {d.year_end_omitted > 0 && <p className={styles.note}>{m.more(d.year_end_omitted)}</p>}
  </section>
}

export function ArchiveContents({ locale }: { locale: Locale }) {
  const m = copy[locale]
  const [active, setActive] = useState<string>(sections[0][0])
  useEffect(() => {
    const targets = sections.map(([id]) => document.getElementById(id)).filter(element => element !== null)
    let frame = 0
    const update = () => {
      frame = 0
      const hash = location.hash.slice(1)
      const positions = targets.map(section => ({ id: section.id, top: section.getBoundingClientRect().top }))
      const explicit = positions.find(section => section.id === hash && section.top >= 0 && section.top <= 112)
      const lastContent = positions.find(section => section.id === 'year-end-observations')
      // The About target sits in the desktop rail, independent of the article's reading position.
      const readingOrder = positions.filter(section => section.id !== 'about-this-archive' || section.top >= (lastContent?.top ?? 0))
      const visible = readingOrder.reduce((current, section) => section.top <= 112 ? section.id : current, sections[0][0] as string)
      const atBottom = window.scrollY + window.innerHeight >= document.documentElement.scrollHeight - 4
      setActive(explicit?.id ?? (atBottom && targets.some(section => section.id === hash) ? hash : visible))
    }
    const schedule = () => { if (!frame) frame = requestAnimationFrame(update) }
    const hashChange = () => {
      const target = location.hash.slice(1)
      if (targets.some(section => section.id === target)) setActive(target)
      schedule()
    }
    update()
    window.addEventListener('scroll', schedule, { passive: true })
    window.addEventListener('resize', schedule)
    window.addEventListener('hashchange', hashChange)
    return () => {
      cancelAnimationFrame(frame)
      window.removeEventListener('scroll', schedule)
      window.removeEventListener('resize', schedule)
      window.removeEventListener('hashchange', hashChange)
    }
  }, [])
  return <nav className={styles.contents} aria-labelledby="archive-contents-heading">
    <SectionHeader id="archive-contents-heading" as="h2" title={m.onPage} variant="compact" />
    <ul>{sections.map(([id, message]) => <li key={id}>
      <a href={`#${id}`} aria-current={active === id ? 'location' : undefined} onClick={() => setActive(id)}>{m[message]}</a>
    </li>)}</ul>
  </nav>
}
