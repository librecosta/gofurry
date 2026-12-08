import { useEffect, useId, useState, type ReactNode } from 'react'
import { CaretDownIcon } from '@phosphor-icons/react/dist/ssr/CaretDown'
import type { Locale } from '../locale-path'
import { CoverageCalendar, EvidenceToggle, Timeline, type TimelineEntry } from '../main/ui/archive'
import { Metric, Table, Tag } from '../main/ui/data-display'
import type { CategoricalPalette } from '../main/ui/categorical-colors'
import { Metadata, SectionHeader } from '../main/ui/editorial'
import { operatingCopy } from '../navigation/site-operating'
import type { Coverage, Fact, FactKind, ObservedFact, OperatingFact, Snapshot } from './read'
import { yearbookCopy as copy } from './messages'
import styles from './yearbook.module.scss'

const sections = [
  ['year-in-review', 'review'], ['observation-coverage', 'coverage'], ['recorded-changes', 'timeline'],
  ['year-end-observations', 'end'], ['about-this-archive', 'about'],
] as const

const colors: Record<FactKind, CategoricalPalette> = {
  technology: 'blue', domain: 'amber', http: 'indigo', dns: 'violet', tls: 'teal', rdap: 'olive',
}
const capabilities: Record<string, string> = {
  'web.http': 'HTTP', 'web.tls': 'TLS', 'web.dns': 'DNS', 'web.rdap': 'RDAP',
}
const technicalKinds = ['dns', 'tls', 'rdap', 'technology'] as const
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

function ArchiveDisclosure({ label, children }: { label: ReactNode; children: ReactNode }) {
  return <details className={styles.disclosure}>
    <summary>{label}<CaretDownIcon size={12} aria-hidden /></summary>
    <div className={styles.disclosureBody}>{children}</div>
  </details>
}

export function YearInReview({ document: d, locale, current }: { document: Snapshot['document']; locale: Locale; current?: boolean }) {
  const m = copy[locale]
  return <section id="year-in-review" tabIndex={-1} aria-labelledby="archive-review-heading">
    <SectionHeader id="archive-review-heading" title={m.review} />
    <div className={styles.metrics}>
      <Metric label={m.days} value={`${d.coverage.days} / ${d.coverage.period_days}`} />
      <Metric label={m.timeline} value={d.timeline.length + d.timeline_omitted} />
      <Metric label={current ? m.latest : m.end} value={d.year_end.length + d.year_end_omitted} />
    </div>
    <Metadata items={[
      { text: `${archiveDate(d.coverage.recorded_from, locale)} – ${archiveDate(d.coverage.recorded_to, locale)} UTC` },
      ...(!current && d.coverage.partial_year ? [{ text: m.partial }] : []),
    ]} />
  </section>
}

function monthLabel(month: string, locale: Locale) {
  return new Intl.DateTimeFormat(locale, { month: locale === 'zh' ? 'numeric' : 'long', timeZone: 'UTC' })
    .format(new Date(`${month}-01`))
}

function dayLabel(day: string, locale: Locale) {
  const number = Number(day.slice(8, 10))
  return locale === 'zh' ? `${number}日` : String(number)
}

function groupBy<T>(items: readonly T[], key: (item: T) => string) {
  const groups = new Map<string, T[]>()
  for (const item of items) {
    const id = key(item)
    const group = groups.get(id)
    if (group) group.push(item)
    else groups.set(id, [item])
  }
  return groups
}

function gapsByMonth(ranges: Coverage['unknown'], locale: Locale) {
  const months = new Map<string, string[]>()
  for (const { from, to } of ranges) {
    let first = from
    while (first <= to) {
      const month = first.slice(0, 7)
      const date = new Date(first)
      const next = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth() + 1, 1))
      const monthEnd = new Date(next.getTime() - 86400000).toISOString().slice(0, 10)
      const last = monthEnd < to ? monthEnd : to
      const labels = months.get(month) ?? []
      labels.push(first === last ? dayLabel(first, locale) : `${dayLabel(first, locale)}–${dayLabel(last, locale)}`)
      months.set(month, labels)
      first = next.toISOString().slice(0, 10)
    }
  }
  return [...months]
}

function CoverageDetails({ data, locale, current }: { data: Coverage; locale: Locale; current: boolean }) {
  const m = copy[locale]
  const days = new Intl.NumberFormat(locale, { style: 'unit', unit: 'day' })
  const rate = new Intl.NumberFormat(locale, { style: 'percent', minimumFractionDigits: 1, maximumFractionDigits: 1 })
  const missingMonths = gapsByMonth(data.unknown, locale)
  const sources = groupBy(data.sources, source => source.host)
  const formatMonths = (months: typeof missingMonths) => months.map(([month, dates]) => <div key={month}>
    <dt>{monthLabel(month, locale)}</dt>
    <dd>{dates.map(date => <span key={date}>{date}</span>)}</dd>
  </div>)
  return <div className={styles.coverageDetails}>
    <ArchiveDisclosure label={m.details}>
      <div className={styles.metrics}>
        <Metric size="compact" label={m.observedDays} value={days.format(data.days)} />
        <Metric size="compact" label={m.unrecordedDays} value={days.format(data.period_days - data.days)} />
        <Metric size="compact" label={m.coverageRate} value={rate.format(data.days / data.period_days)} />
      </div>
      <meter className={styles.coverageMeter} min={0} max={data.period_days} value={data.days} aria-label={m.coverageRate} />
      <div className={styles.coverageLists}>
        <div><h3>{m.unknown}</h3>
          {missingMonths.length > 0
            ? <dl className={styles.gapMonths}>{formatMonths(missingMonths.slice(0, 3))}</dl>
            : <p className={styles.note}>{current ? m.noGapsToDate : m.noGaps}</p>}
          {missingMonths.length > 3 && <ArchiveDisclosure label={m.otherMonths}>
            <dl className={styles.gapMonths}>{formatMonths(missingMonths.slice(3))}</dl>
          </ArchiveDisclosure>}
        </div>
        {sources.size > 0 && <div><h3>{m.sources}</h3>
          <ul className={styles.sourceList} role="list">{[...sources].map(([host, entries]) => {
            const regions = [...new Set(entries.flatMap(entry => entry.regions ?? []))].sort()
            return <li key={host}>
              <h4>{host}</h4>
              <div className={styles.sourceCapabilities}>{entries.map(({ capability }) =>
                <Tag key={capability}>{capabilities[capability] ?? capability}</Tag>)}</div>
              {regions.length > 0 && <p>{regions.map(region => region.toUpperCase()).join(' · ')}</p>}
              <ArchiveDisclosure label={m.sourceDetails}>
                <dl className={styles.sourceScopes}>{entries.map(({ capability, regions, scopes }) => <div key={capability}>
                  <dt>{capabilities[capability] ?? capability}</dt>
                  <dd>{[...(regions ?? []).map(region => region.toUpperCase()), m.scopeCount(scopes)].join(' · ')}</dd>
                </div>)}</dl>
              </ArchiveDisclosure>
            </li>
          })}</ul>
          {data.sources_omitted > 0 && <p className={styles.note}>{m.more(data.sources_omitted)}</p>}
        </div>}
      </div>
    </ArchiveDisclosure>
  </div>
}

export function ArchiveCoverage({ data, locale, year, through }: { data: Coverage; locale: Locale; year: number; through?: string }) {
  const m = copy[locale]
  return <section id="observation-coverage" tabIndex={-1} aria-labelledby="archive-coverage-heading">
    <div className={styles.headingWithDate}>
      <SectionHeader id="archive-coverage-heading" title={m.coverage} />
      <Metadata items={[{ text: `${archiveDate(`${year}-01-01`, locale, true)} – ${archiveDate(through ?? `${year}-12-31`, locale)} UTC` }]} />
    </div>
    <CoverageCalendar key={year} year={year} months={data.months} locale={locale} through={through} />
    <p className={styles.coverageNote}>{m.coverageNote}</p>
    <CoverageDetails data={data} locale={locale} current={Boolean(through)} />
  </section>
}

function Evidence({ facts, locale, change = false }: { facts: readonly ObservedFact[]; locale: Locale; change?: boolean }) {
  const m = copy[locale]
  const utc = (value: string) => <time dateTime={value}>{value.replace('T', ' ').replace('Z', ' UTC')}</time>
  return <div className={styles.evidencePanel}>{facts.map(fact => {
    const addressHistory = fact.kind === 'domain'
    const fingerprint = fact.kind === 'dns' || fact.kind === 'tls'
    return <dl className={styles.evidenceFacts} key={fact.reference}>
      <div><dt>{m.source}</dt><dd>{fact.host} · {addressHistory ? m.addressHistory : capabilities[fact.capability] ?? fact.capability}</dd></div>
      {!addressHistory && <div><dt>{m.region}</dt><dd>{fact.vantage.toUpperCase()}</dd></div>}
      {fact.dimension && <div><dt>{m.dimensions}</dt><dd><code>{fact.dimension}</code></dd></div>}
      <div><dt>{change ? m.detected : m.firstDetected}</dt><dd>{utc(fact.detected)}</dd></div>
      {(!change || fact.detected !== fact.observed) && <div><dt>{m.observed}</dt><dd>{utc(fact.observed)}</dd></div>}
      {fact.previous && <div><dt>{m.before}</dt><dd>{fingerprint ? <code>{fact.previous}</code> : fact.previous}</dd></div>}
      <div><dt>{fact.previous ? m.after : m.result}</dt><dd>{fingerprint ? <code>{fact.value}</code> : changeValue(fact)}</dd></div>
      <div><dt>{m.confidenceLabel}</dt><dd>{m.confidence[fact.confidence]}</dd></div>
      {Boolean(fact.signals?.length) && <div><dt>{m.signals}</dt><dd><code>{fact.signals?.join(' · ')}</code></dd></div>}
      <div><dt>{m.ruleset}</dt><dd><code>{fact.ruleset}</code></dd></div>
      <div><dt>{m.ref}</dt><dd><code>{fact.reference}</code></dd></div>
    </dl>
  })}</div>
}

const factDate = (fact: Fact) => fact.kind === 'operating'
  ? fact.operating.effective_on ?? fact.operating.confirmed_at : fact.detected

function operatingEntry(fact: OperatingFact, locale: Locale): TimelineEntry {
  const state = operatingCopy[locale]
  const zh = locale === 'zh'
  const titles = zh ? { active: '恢复运营', suspended: '暂停运营', read_only: '转为只读存档', closed: '正式闭站' }
    : { active: 'Operations resumed', suspended: 'Operations suspended', read_only: 'Became a read-only archive', closed: 'Site closed' }
  const { effective_on, confirmed_at } = fact.operating
  const at = factDate(fact)
  return {
    id: fact.reference, dateTime: at, date: dayLabel(at, locale),
    category: { label: state.label, palette: colors.domain }, title: titles[fact.value],
    summary: <><p className={styles.changeValues}><span>{state[fact.previous]}</span><span>→</span><span>{state[fact.value]}</span></p>
      {!effective_on && <Metadata items={[{ text: zh ? '日期为 GoFurry 确认时间' : 'Date reflects GoFurry confirmation' }]} />}</>,
    evidence: { label: zh ? '运营确认' : 'Editorial confirmation', content: <div className={styles.evidencePanel}>
      <dl className={styles.evidenceFacts}>
        {effective_on && <div><dt>{zh ? '实际生效日期' : 'Effective date'}</dt><dd><time dateTime={effective_on}>{archiveDate(effective_on, locale)}</time></dd></div>}
        <div><dt>{zh ? 'GoFurry 确认时间' : 'Confirmed by GoFurry'}</dt><dd><time dateTime={confirmed_at}>{confirmed_at.replace('T', ' ').replace('Z', ' UTC')}</time></dd></div>
      </dl>
    </div> },
  }
}

function timelineEntry(events: Fact[], locale: Locale): TimelineEntry {
  if (events[0].kind === 'operating') return operatingEntry(events[0], locale)
  const facts = events.filter((event): event is ObservedFact => event.kind !== 'operating')
  const m = copy[locale]
  const fact = facts.find(item => item.confidence === 'high') ?? facts[0]
  const category = fact.kind === 'dns' ? ['DNS', fact.dimension].filter(Boolean).join(' ')
    : fact.kind === 'tls' ? 'TLS' : fact.kind === 'rdap' ? 'RDAP' : fact.kind === 'http' ? 'HTTP' : m.labels[fact.kind]
  const destinations = fact.kind === 'domain' || fact.kind === 'http'
  return {
    id: facts[0].reference, dateTime: fact.detected, date: dayLabel(fact.detected, locale),
    category: { label: category, palette: colors[fact.kind] },
    title: m.changes[fact.kind](changeValue(fact)),
    summary: destinations && fact.previous ? <p className={styles.changeValues}>
      <span>{fact.previous}</span><span>→</span><span>{fact.value}</span>
    </p> : <Metadata items={[{ text: fact.host }, { text: m.confidence[fact.confidence] }]} />,
    evidence: {
      label: facts.length > 1 ? `${m.evidence} (${facts.length})` : m.evidence,
      content: <Evidence facts={facts} locale={locale} change />,
    },
  }
}

function MonthChanges({ month, facts, locale }: { month: string; facts: Fact[]; locale: Locale }) {
  const m = copy[locale]
  // The document provides public fingerprints, so keep each source's evidence
  // even when the published values and exact detection time agree.
  const events = [...groupBy(facts, fact => fact.kind === 'operating' ? fact.reference : JSON.stringify([
    fact.detected, fact.kind, fact.capability, fact.dimension, fact.host, fact.previous, fact.value,
  ])).values()]
  const routine = events.filter(event => technicalKinds.some(kind => kind === event[0].kind) &&
    !event.some(fact => fact.kind === 'technology' && fact.confidence === 'high'))
  const important = events.filter(event => !routine.includes(event))
  const counts = technicalKinds.flatMap(kind => {
    const n = routine.filter(event => event[0].kind === kind).length
    return n ? [m.routineCount[kind](n)] : []
  })
  return <div className={styles.changeMonth}>
    <div className={styles.monthHeading}>
      <h3>{monthLabel(month, locale)}</h3>
      <Metadata items={[{ text: m.records(facts.length) }, ...(facts.length === events.length ? [] : [{ text: m.events(events.length) }])]} />
    </div>
    {important.length > 0 && <Timeline entries={important.map(event => timelineEntry(event, locale))} />}
    {routine.length > 0 && <div className={styles.routine}>
      <ArchiveDisclosure label={<span>{m.routine}<small>{counts.join(' · ')}</small></span>}>
        <Timeline entries={routine.map(event => timelineEntry(event, locale))} />
      </ArchiveDisclosure>
    </div>}
  </div>
}

export function RecordedChanges({ document: d, locale }: { document: Snapshot['document']; locale: Locale }) {
  const m = copy[locale]
  const ordered = [...d.timeline].sort((a, b) => factDate(a).localeCompare(factDate(b)))
  const byMonth = groupBy(ordered, fact => factDate(fact).slice(0, 7))
  return <section id="recorded-changes" tabIndex={-1} aria-labelledby="archive-changes-heading">
    <SectionHeader id="archive-changes-heading" title={m.timeline} />
    {byMonth.size > 0 ? [...byMonth].map(([month, facts]) => <MonthChanges key={month} month={month} facts={facts} locale={locale} />)
      : <p className={styles.note}>{m.noChanges}</p>}
    {d.timeline_omitted > 0 && <p className={styles.note}>{m.more(d.timeline_omitted)}</p>}
  </section>
}

function YearEndRow({ fact, locale }: { fact: ObservedFact; locale: Locale }) {
  const m = copy[locale]
  const [expanded, setExpanded] = useState(false)
  const evidenceId = useId()
  return <>
    <tr>
      <th scope="row">{m.labels[fact.kind]}{fact.dimension && fact.kind === 'dns' && ` · ${fact.dimension}`}</th>
      <td>{fact.kind === 'technology' ? <Tag palette={colors.technology}>{changeValue(fact)}</Tag>
        : fact.kind === 'dns' || fact.kind === 'tls' ? <code>{changeValue(fact)}</code> : changeValue(fact)}
        <Metadata items={[{ text: fact.host }, { text: fact.vantage.toUpperCase() }]} />
      </td>
      <td className={styles.tableDate}><time dateTime={fact.observed}>{archiveDate(fact.observed, locale)}</time></td>
      <td><EvidenceToggle label={m.evidence} expanded={expanded} controls={evidenceId} onToggle={() => setExpanded(value => !value)} /></td>
    </tr>
    <tr id={evidenceId} data-table-detail hidden={!expanded}>
      <td colSpan={4}><Evidence facts={[fact]} locale={locale} /></td>
    </tr>
  </>
}

export function YearEndObservations({ document: d, locale, current }: { document: Snapshot['document']; locale: Locale; current?: boolean }) {
  const m = copy[locale]
  return <section id="year-end-observations" tabIndex={-1} aria-labelledby="archive-end-heading">
    <SectionHeader id="archive-end-heading" title={current ? m.latest : m.end} />
    {d.year_end.length > 0 ? <div className={styles.endTable}><Table caption={current ? m.latest : m.end} size="compact" variant="striped">
      <colgroup><col /><col /><col /><col /></colgroup>
      <thead><tr><th scope="col">{m.type}</th><th scope="col">{m.result}</th><th scope="col">{m.observed}</th><th scope="col">{m.evidence}</th></tr></thead>
      <tbody>{d.year_end.map(fact => <YearEndRow key={fact.reference} fact={fact} locale={locale} />)}</tbody>
    </Table></div> : <p className={styles.note}>{current ? m.noLatest : m.noEnd}</p>}
    {d.year_end_omitted > 0 && <p className={styles.note}>{m.more(d.year_end_omitted)}</p>}
  </section>
}

export function ArchiveContents({ locale, current }: { locale: Locale; current?: boolean }) {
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
      <a href={`#${id}`} aria-current={active === id ? 'location' : undefined} onClick={() => setActive(id)}>{current && message === 'end' ? m.latest : m[message]}</a>
    </li>)}</ul>
  </nav>
}
