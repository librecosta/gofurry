import { useState, type ReactNode } from 'react'
import { entityPath } from '../catalog/public-path'
import { technologyNames } from '../catalog/site-technology-labels'
import type { Locale, Region } from '../locale-path'
import { InternalLink } from '../main/ui/actions'
import { SectionHeader } from '../main/ui/editorial'
import { EmptyState } from '../main/ui/feedback'
import { SelectField } from '../main/ui/picker-fields'
import { SiteLogo } from '../navigation/cards'
import { categories } from '../navigation/messages'
import { operatingCopy } from '../navigation/site-operating'
import type { SitesYearbook } from './channel-data'
import { yearbookPath } from './path'
import { YearbookSectionData } from './section-data'
import type { YearbookSelection } from './section-load'
import { siteCapabilities, siteChangeCategories, type Infrastructure, type SiteChangeCategory, type SiteIdentity, type SiteYearbookChange } from './sites-data'
import { sitesYearbookCopy } from './sites-messages'
import { SitesObservationCalendar } from './sites-observation-calendar'
import base from './channel-yearbook.module.scss'
import styles from './sites-yearbook.module.scss'

export function SitesYearbookSections({ selection, region, report }: {
  selection: YearbookSelection; region: Region; report: SitesYearbook
}) {
  const { locale, year } = selection
  const m = sitesYearbookCopy[locale]
  const [category, setCategory] = useState<SiteChangeCategory | ''>('')
  const number = new Intl.NumberFormat(locale).format
  const date = new Intl.DateTimeFormat(locale, { dateStyle: 'medium', timeZone: 'UTC' })
  const empty = <EmptyState title={m.empty} />
  const link = (site: SiteIdentity) => <InternalLink preload={false} lang={site.locale}
    to={entityPath('sites', site.public_id, site.slug, locale, region)}>{site.name}</InternalLink>

  function directory(section: 'discoveries' | 'archives') {
    return <section aria-labelledby={`sites-yearbook-${section}`}>
      <SectionHeader id={`sites-yearbook-${section}`} title={m[section]} />
      <YearbookSectionData channel="sites" selection={selection} section={section} title={m[section]}>{(data, pagination) =>
        data.items.length ? <>
          <p className={styles.hint}>{m.listTotal(number(data.total))}</p>
          <ul className={styles.directory}>{data.items.map(site => <li key={site.public_id}>
            <SiteLogo className={styles.logo} src={site.logo_url} name={site.name} locale={site.locale} />
            <div>
              {section === 'archives' ? <InternalLink preload={false} lang={site.locale}
                to={yearbookPath(site.public_id, site.slug, site.year, locale, region)}>{site.name}</InternalLink> : link(site)}
              <p>{section === 'archives' ? `${site.year} · ${site.edition === 'current' ? m.editionCurrent : m.editionHistorical}` :
                [categoryLabel(site.category ?? '', locale), operatingCopy[locale][site.operating]].join(' · ')}</p>
            </div>
            {section === 'discoveries' && <time dateTime={site.at}>{date.format(Date.parse(site.at))}</time>}
          </li>)}</ul>
          {pagination}
        </> : empty}
      </YearbookSectionData>
    </section>
  }

  return <>
    {directory('discoveries')}
    <section aria-labelledby="sites-yearbook-landscape">
      <SectionHeader id="sites-yearbook-landscape" title={m.landscape} description={m.scope} />
      <YearbookSectionData channel="sites" selection={selection} section="landscape" title={m.landscape}>{data => data.sites ? <>
        <Figures values={[[m.sites, data.sites]]} number={number} />
        <div className={styles.columns}>
          <Distribution title={m.currentCategory} entries={data.categories} total={data.sites}
            name={code => categoryLabel(code, locale)} number={number} />
          <Distribution title={report.current ? m.currentOperating : m.historicalOperating} entries={data.operating}
            total={data.sites} name={code => operatingLabel(code, locale)} number={number} />
        </div>
      </> : empty}</YearbookSectionData>
    </section>
    <section aria-labelledby="sites-yearbook-infrastructure">
      <SectionHeader id="sites-yearbook-infrastructure" title={m.infrastructure} description={m.infrastructureScope} />
      <YearbookSectionData channel="sites" selection={selection} section="infrastructure" title={m.infrastructure}>{data =>
        data.sites ? <InfrastructureReport data={data} locale={locale} number={number} /> : empty}
      </YearbookSectionData>
    </section>
    <section aria-labelledby="sites-yearbook-observation">
      <SectionHeader id="sites-yearbook-observation" title={m.observation} description={m.coverageNote} />
      <Figures values={[[m.sites, report.metrics.observed], [m.siteDays, report.coverage.site_days],
        [m.calendarDays, report.coverage.observed_days]]} number={number} />
      <SitesObservationCalendar year={year} locale={locale} coverage={report.coverage.days} />
      <YearbookSectionData channel="sites" selection={selection} section="observation" title={m.observation}>{data =>
        <div className={styles.tableWrap}><table className={styles.table}>
          <thead><tr><th scope="col">{m.capability}</th><th scope="col">{m.sites}</th><th scope="col">{m.siteDays}</th><th scope="col">{m.range}</th></tr></thead>
          <tbody>{siteCapabilities.map(capability => {
            const item = data[capability]
            return <tr key={capability}><th scope="row">{m.capabilities[capability]}</th>
              <td>{number(item?.sites ?? 0)}</td><td>{number(item?.site_days ?? 0)}</td>
              <td>{item ? date.formatRange(Date.parse(item.from), Date.parse(item.through)) : m.noObservation}</td></tr>
          })}</tbody>
        </table></div>}
      </YearbookSectionData>
    </section>
    <section aria-labelledby="sites-yearbook-changes">
      <SectionHeader id="sites-yearbook-changes" title={m.changes} />
      <SelectField label={m.filter} size="compact" value={category || 'all'}
        options={[{ value: 'all', label: m.standard }, ...siteChangeCategories.map(value => ({ value, label: m[value] }))]}
        onValueChange={value => setCategory(siteChangeCategories.find(option => option === value) ?? '')} />
      <YearbookSectionData channel="sites" selection={selection} section="changes" title={m.changes} key={category}
        category={category || undefined}>{(data, pagination) => data.items.length ? <>
        <p className={styles.hint}>{m.changesTotal(number(data.total), number(data.sites))}</p>
        <ul className={styles.records}>{data.items.map(change => {
          const transition = changeValues(change, locale, date)
          return <li key={`${change.category}/${change.id}/${change.at}`}>
            <div>{link(change)}
              <p>{[changeLabel(change, locale), change.record_type, change.egress?.toUpperCase()].filter(Boolean).join(' · ')}</p>
              {transition && <p>{transition}</p>}
            </div>
            <div className={styles.changeDate}>
              <time dateTime={change.effective_on ?? change.at}>{date.format(Date.parse(change.effective_on ?? change.at))}</time>
              {change.confirmed_at && <small>{m.confirmed} <time dateTime={change.confirmed_at}>{date.format(Date.parse(change.confirmed_at))}</time></small>}
            </div>
          </li>
        })}</ul>{pagination}
      </> : empty}</YearbookSectionData>
    </section>
    {directory('archives')}
    <section aria-labelledby="sites-yearbook-attention">
      <SectionHeader id="sites-yearbook-attention" title={m.attention} description={m.attentionScope} />
      <YearbookSectionData channel="sites" selection={selection} section="attention" title={m.attention}>{data =>
        data.views === null || data.clicks === null ? empty : <>
          <Figures values={[[m.views, data.views], [m.clicks, data.clicks]]} number={number} />
          <div className={styles.columns}>
            <Ranking title={m.byViews} items={data.view_leaders} link={link} number={number} empty={m.empty} />
            <Ranking title={m.byClicks} items={data.click_leaders} link={link} number={number} empty={m.empty} />
          </div>
        </>}
      </YearbookSectionData>
    </section>
  </>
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
  return before === after ? '' : `${before || m.unknown} → ${after || m.unknown}`
}

function Figures({ values, number }: { values: [string, number][]; number: (n: number) => string }) {
  return <dl className={base.figures}>{values.map(([label, value]) => <div key={label}>
    <dt>{label}</dt><dd>{number(value)}</dd>
  </div>)}</dl>
}

function InfrastructureReport({ data, locale, number }: { data: Infrastructure; locale: Locale; number: (n: number) => string }) {
  const m = sitesYearbookCopy[locale]
  const unknownTLS = data.tls_observed - Object.values(data.tls_versions).reduce((sum, count) => sum + count, 0)
  const label = (id: string) => technologyNames[id] ?? id
  return <>
    <Figures number={number} values={[[m.technicalSites, data.sites], [m.https, data.https],
      [m.tlsObserved, data.tls_observed], [m.verified, data.verified_tls], [m.technologySites, data.technology_sites], [m.rdapSites, data.rdap_sites]]} />
    <div className={styles.columns}>
      <Distribution title={m.tlsVersions} entries={{ ...data.tls_versions, ...(unknownTLS ? { '': unknownTLS } : {}) }}
        total={data.tls_observed} name={version => version || m.tlsUnknown} number={number} />
      <Distribution title={m.suffixes} entries={data.domain_suffixes} total={data.sites} name={suffix => `.${suffix}`} number={number} />
      <Distribution title={m.registrars} entries={Object.fromEntries(Object.entries(data.registrars).map(([id, row]) => [id, row.sites]))}
        total={data.rdap_sites} name={id => data.registrars[id].name || `IANA #${id}`} number={number} />
      {Object.entries(data.technologies).sort(([a], [b]) => a.localeCompare(b)).map(([code, entries]) => <Distribution key={code}
        title={m.technologyCategory[code as keyof typeof m.technologyCategory] ?? m.other} entries={entries}
        total={data.technology_sites} name={label} number={number} />)}
    </div>
  </>
}

function Distribution({ title, entries, total, name, number }: {
  title: string; entries: Record<string, number>; total: number; name: (code: string) => string; number: (n: number) => string
}) {
  const rows = Object.entries(entries).sort(([a, x], [b, y]) => y - x || a.localeCompare(b))
  return rows.length ? <div>
    <SectionHeader as="h3" variant="compact" title={title} />
    <dl className={styles.distribution}>
      {rows.map(([code, value]) => <div key={code}><dt>{name(code)}</dt>
        <dd>{number(value)} / {number(total)}</dd><meter aria-label={name(code)} value={value} max={total} /></div>)}
    </dl>
  </div> : null
}

function Ranking({ title, items, link, number, empty }: {
  title: string; items: (SiteIdentity & { value: number })[]; link: (site: SiteIdentity) => ReactNode; number: (n: number) => string; empty: string
}) {
  return <div><SectionHeader as="h3" variant="compact" title={title} />
    {items.length ? <ol className={styles.ranking}>{items.map(site => <li key={site.public_id}>
      {link(site)}<strong>{number(site.value)}</strong>
    </li>)}</ol> : <p className={styles.hint}>{empty}</p>}
  </div>
}
