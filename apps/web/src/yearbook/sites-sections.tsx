import { useState } from 'react'
import { entityPath } from '../catalog/public-path'
import { technologyNames } from '../catalog/site-technology-labels'
import type { Locale, Region } from '../locale-path'
import { InternalLink } from '../main/ui/actions'
import { Tag } from '../main/ui/data-display'
import { SectionHeader } from '../main/ui/editorial'
import { EmptyState } from '../main/ui/feedback'
import { Tabs } from '../main/ui/navigation'
import { SelectField } from '../main/ui/picker-fields'
import { SiteLogo } from '../navigation/cards'
import { categories } from '../navigation/messages'
import { categoryPalettes } from '../navigation/palettes'
import { operatingCopy } from '../navigation/site-operating'
import type { SitesYearbook } from './channel-data'
import { yearbookPath } from './path'
import { YearbookSectionData } from './section-data'
import type { YearbookSelection } from './section-load'
import { siteCapabilities, siteChangeCategories, type Infrastructure, type SiteChangeCategory, type SiteRank, type SiteYearbookChange } from './sites-data'
import { sitesYearbookCopy } from './sites-messages'
import { SitesObservationCalendar } from './sites-observation-calendar'
import { YearbookDetails, YearbookDistribution } from './yearbook-ui'
import base from './channel-yearbook.module.scss'
import styles from './sites-yearbook.module.scss'

const directoryKinds = ['discoveries', 'archives'] as const
type DirectoryKind = typeof directoryKinds[number]

export function SitesYearbookSections({ selection, region, report }: {
  selection: YearbookSelection; region: Region; report: SitesYearbook
}) {
  const { locale, year } = selection
  const m = sitesYearbookCopy[locale]
  const [category, setCategory] = useState<SiteChangeCategory | ''>('')
  const number = new Intl.NumberFormat(locale).format
  const date = new Intl.DateTimeFormat(locale, { dateStyle: 'medium', timeZone: 'UTC' })
  const observedAt = new Intl.DateTimeFormat(locale, { dateStyle: 'medium', timeStyle: 'short', timeZone: 'UTC' })
  const empty = <EmptyState title={m.empty} />

  function ranking(title: string, label: string, count: number, items: SiteRank[]) {
    return <div className={base.board}>
      <h3>{label}</h3><div className={base.attentionTotal}>{number(count)}</div>
      {items.length ? <ol className={base.ranking} role="list" aria-label={title}>{items.map((site, i) => <li key={site.public_id}>
        <InternalLink className={styles.rankRow} preload={false} lang={site.locale}
          to={entityPath('sites', site.public_id, site.slug, locale, region)}>
          <span className={styles.rank}>{i + 1}</span>
          <SiteLogo className={styles.rankLogo} src={site.logo_url} name={site.name} locale={site.locale} />
          <span className={styles.siteName}>{site.name}</span>
          <strong className={base.rankValue}>{number(site.value)}</strong>
        </InternalLink>
      </li>)}</ol> : <p className={base.note}>{m.empty}</p>}
    </div>
  }

  return <>
    <AnnualSites selection={selection} region={region} report={report} number={number} date={date} />
    <section className={base.section} aria-labelledby="sites-yearbook-landscape">
      <SectionHeader id="sites-yearbook-landscape" title={m.landscape} />
      <YearbookSectionData channel="sites" selection={selection} section="landscape" title={m.landscape}>{data => data.sites ? <>
        <p className={base.note}>{m.landscapeCount(number(data.sites))}</p>
        <div className={styles.landscape}>
          <Distribution title={m.currentCategory} entries={data.categories} total={data.sites}
            name={code => categoryLabel(code, locale)} locale={locale} />
          <Distribution title={report.current ? m.currentOperating : m.historicalOperating} entries={data.operating}
            total={data.sites} name={code => operatingLabel(code, locale)} locale={locale} />
        </div>
      </> : empty}</YearbookSectionData>
    </section>
    <section className={base.section} aria-labelledby="sites-yearbook-infrastructure">
      <SectionHeader id="sites-yearbook-infrastructure" title={m.infrastructure} />
      <YearbookSectionData channel="sites" selection={selection} section="infrastructure" title={m.infrastructure}>{data =>
        data.sites ? <InfrastructureReport data={data} locale={locale} number={number} /> : empty}
      </YearbookSectionData>
    </section>
    <section className={base.section} aria-labelledby="sites-yearbook-observation">
      <SectionHeader id="sites-yearbook-observation" title={m.observation} />
      <Figures className={styles.observationFigures} values={[[m.observedSites, report.metrics.observed], [m.siteDays, report.coverage.site_days],
        [m.calendarDays, report.coverage.observed_days]]} number={number} />
      <SitesObservationCalendar year={year} locale={locale} coverage={report.coverage.days} />
      <p className={base.note}>{m.coverageNote}</p>
      <YearbookSectionData channel="sites" selection={selection} section="observation" title={m.observation}>{data => <>
        <Figures className={styles.capabilityFigures} values={siteCapabilities.map(capability =>
          [m.capabilities[capability], data[capability]?.sites ?? 0])} number={number} />
        <YearbookDetails label={m.capabilityDetails}>
          <div className={styles.tableWrap}><table className={base.detailTable}>
            <thead><tr><th scope="col">{m.capability}</th><th scope="col">{m.observedSites}</th><th scope="col">{m.siteDays}</th><th scope="col">{m.range}</th></tr></thead>
            <tbody>{siteCapabilities.map(capability => {
              const item = data[capability]
              return <tr key={capability}><th scope="row">{m.capabilities[capability]}</th>
                <td>{number(item?.sites ?? 0)}</td><td>{number(item?.site_days ?? 0)}</td>
                <td>{item ? date.formatRange(Date.parse(item.from), Date.parse(item.through)) : m.noObservation}</td></tr>
            })}</tbody>
          </table></div>
        </YearbookDetails>
      </>}</YearbookSectionData>
    </section>
    <section className={base.section} aria-labelledby="sites-yearbook-changes">
      <div className={base.changeHeader + ' ' + styles.changesHeading}>
        <SectionHeader id="sites-yearbook-changes" title={m.changes} />
        <SelectField label={m.filter} size="compact" hideLabel value={category || 'all'}
          options={[{ value: 'all', label: m.standard }, ...siteChangeCategories.map(value => ({ value, label: m[value] }))]}
          onValueChange={value => setCategory(siteChangeCategories.find(option => option === value) ?? '')} />
      </div>
      <YearbookSectionData channel="sites" selection={selection} section="changes" title={m.changes} key={category}
        category={category || undefined}>{(data, pagination) => data.items.length ? <>
        <p className={base.note}>{m.changesTotal(number(data.total), number(data.sites))}</p>
        <ul className={base.records}>{data.items.map(change => {
          const transition = changeValues(change, locale, date)
          const technical = change.category === 'technical'
          const source = [change.record_type, change.egress?.toUpperCase()].filter(Boolean).join(' · ')
          const effective = change.effective_on ?? change.at
          return <li key={change.category + '/' + change.id + '/' + change.at}>
            <div className={base.changeHeadline}>
              <InternalLink preload={false} lang={change.locale} to={entityPath('sites', change.public_id, change.slug, locale, region)}>{change.name}</InternalLink>
              <span>{changeLabel(change, locale)}</span>
            </div>
            {transition && <p className={base.changeValues}>{transition}</p>}
            <p className={base.note}>
              <time dateTime={effective}>{technical ? observedAt.format(Date.parse(effective)) + ' UTC' : date.format(Date.parse(effective))}</time>
              {change.confirmed_at && <> · {m.confirmed} <time dateTime={change.confirmed_at}>{date.format(Date.parse(change.confirmed_at))}</time></>}
              {source && ' · ' + source}
            </p>
          </li>
        })}</ul>{pagination}
      </> : empty}</YearbookSectionData>
    </section>
    <section className={base.section} aria-labelledby="sites-yearbook-attention">
      <SectionHeader id="sites-yearbook-attention" title={m.attention} />
      <YearbookSectionData channel="sites" selection={selection} section="attention" title={m.attention}>{data =>
        data.views === null || data.clicks === null ? empty : <div className={base.boards}>
          {ranking(m.byViews, m.views, data.views, data.view_leaders)}
          {ranking(m.byClicks, m.clicks, data.clicks, data.click_leaders)}
        </div>}
      </YearbookSectionData>
    </section>
  </>
}

function AnnualSites({ selection, region, report, number, date }: {
  selection: YearbookSelection; region: Region; report: SitesYearbook
  number: Intl.NumberFormat['format']; date: Intl.DateTimeFormat
}) {
  const { locale } = selection
  const m = sitesYearbookCopy[locale]
  const totals = { discoveries: report.metrics.added, archives: report.metrics.individual_yearbooks }
  const [selected, setSelected] = useState<DirectoryKind>(() => !totals.discoveries && totals.archives ? 'archives' : 'discoveries')
  return <section className={base.section} aria-labelledby="sites-yearbook-entries">
    <SectionHeader id="sites-yearbook-entries" title={m.entries} />
    <Tabs.Root value={selected} onValueChange={setSelected}>
      <Tabs.List aria-label={m.entries}>
        {directoryKinds.map(kind => <Tabs.Tab key={kind} value={kind}>
          {m[kind]} <span className={base.tabCount}>{number(totals[kind])}</span>
        </Tabs.Tab>)}
      </Tabs.List>
      {directoryKinds.map(kind => <Tabs.Panel key={kind} value={kind} keepMounted>
        <YearbookSectionData channel="sites" selection={selection} section={kind} title={m[kind]} active={selected === kind}>{(data, pagination) =>
          data.items.length ? <>
            <ul className={styles.directory} role="list">{data.items.map(site => <li key={site.public_id}>
              <InternalLink preload={false} lang={site.locale} className={styles.siteRow}
                to={kind === 'archives' ? yearbookPath(site.public_id, site.slug, site.year, locale, region)
                  : entityPath('sites', site.public_id, site.slug, locale, region)}>
                <SiteLogo className={styles.logo} src={site.logo_url} name={site.name} locale={site.locale} />
                <span className={styles.siteCopy}>
                  <strong className={styles.siteName}>{site.name}</strong>
                  {kind === 'archives' ? <time dateTime={String(site.year)}>{site.year}</time> : <span className={styles.siteMeta}>
                    <Tag palette={categoryPalettes[site.category as keyof typeof categoryPalettes]}>{categoryLabel(site.category ?? '', locale)}</Tag>
                    {site.operating !== 'active' && <span>{operatingLabel(site.operating, locale)}</span>}
                    <time dateTime={site.at}>{date.format(Date.parse(site.at))}</time>
                  </span>}
                </span>
              </InternalLink>
            </li>)}</ul>
            {pagination}
          </> : <EmptyState title={m.empty} />}
        </YearbookSectionData>
      </Tabs.Panel>)}
    </Tabs.Root>
  </section>
}

function categoryLabel(code: string, locale: Locale) {
  return categories[code as keyof typeof categories]?.[locale] ?? sitesYearbookCopy[locale].uncategorized
}

function operatingLabel(code: string, locale: Locale) {
  const status = operatingCopy[locale]
  const known = (['active', 'read_only', 'suspended', 'closed'] as const).find(value => value === code)
  return known ? status[known] : sitesYearbookCopy[locale].unknown
}

function changeLabel(change: SiteYearbookChange, locale: Locale) {
  const m = sitesYearbookCopy[locale]
  if (change.category === 'operating') return operatingLabel(change.kind, locale)
  if (change.category === 'address') return m.address
  if (change.kind.startsWith('tech.detected.')) return technologyNames[change.kind.slice('tech.detected.'.length)] ?? m.technology
  return ({ 'tls.certificate': m.certificates, 'dns.rrset': m.dns, 'http.response': m.http, 'rdap.registration': m.rdap })[change.kind] ?? m.technical
}

function changeValues(change: SiteYearbookChange, locale: Locale, date: Intl.DateTimeFormat) {
  const m = sitesYearbookCopy[locale]
  const format = (value: SiteYearbookChange['before']): string => {
    if (value === null) return ''
    if (typeof value === 'object') {
      const expires = value.expires ? Date.parse(value.expires) : NaN
      return [value.version, Number.isFinite(expires) ? date.format(expires) : null].filter(Boolean).join(' · ')
    }
    if (change.category === 'operating' && typeof value === 'string') return operatingLabel(value, locale)
    if (typeof value === 'string' && change.kind.startsWith('tech.detected.')) return m.confidence[value as keyof typeof m.confidence] ?? ''
    return String(value)
  }
  const before = format(change.before), after = format(change.after)
  return before === after ? '' : (before || m.unknown) + ' → ' + (after || m.unknown)
}

function Figures({ values, number, className }: {
  values: [string, number][]; number: Intl.NumberFormat['format']; className?: string
}) {
  return <dl className={base.compactFigures + ' ' + (className ?? '')}>{values.map(([label, value]) => <div key={label}>
    <dt>{label}</dt><dd>{number(value)}</dd>
  </div>)}</dl>
}

function InfrastructureReport({ data, locale, number }: { data: Infrastructure; locale: Locale; number: Intl.NumberFormat['format'] }) {
  const m = sitesYearbookCopy[locale]
  const unknownTLS = data.tls_observed - Object.values(data.tls_versions).reduce((sum, count) => sum + count, 0)
  const label = (id: string) => technologyNames[id] ?? id
  return <>
    <Figures className={styles.technicalFigures} number={number} values={[[m.technicalSites, data.sites], [m.https, data.https],
      [m.tlsObserved, data.tls_observed], [m.verified, data.verified_tls], [m.technologySites, data.technology_sites], [m.rdapSites, data.rdap_sites]]} />
    <div className={styles.infrastructure}>
      <Distribution title={m.tlsVersions} entries={{ ...data.tls_versions, ...(unknownTLS ? { '': unknownTLS } : {}) }}
        total={data.tls_observed} name={version => version || m.tlsUnknown} locale={locale} />
      <Distribution title={m.suffixes} entries={data.domain_suffixes} total={data.sites} name={suffix => '.' + suffix} locale={locale} />
      <Distribution title={m.registrars} entries={Object.fromEntries(Object.entries(data.registrars).map(([id, row]) => [id, row.sites]))}
        total={data.rdap_sites} name={id => data.registrars[id].name || 'IANA #' + id} locale={locale} />
      {Object.entries(data.technologies).sort(([a], [b]) => a.localeCompare(b)).map(([code, entries]) => <Distribution key={code}
        title={m.technologyCategory[code as keyof typeof m.technologyCategory] ?? m.other} entries={entries}
        total={data.technology_sites} name={label} locale={locale} />)}
    </div>
  </>
}

function Distribution({ title, entries, total, name, locale }: {
  title: string; entries: Record<string, number>; total: number; name: (code: string) => string; locale: Locale
}) {
  const rows = Object.entries(entries).sort(([a, x], [b, y]) => y - x || a.localeCompare(b))
  return <YearbookDistribution title={title} total={total} locale={locale}
    entries={rows.map(([id, value]) => ({ id, label: name(id), value, unknown: !id }))} />
}
