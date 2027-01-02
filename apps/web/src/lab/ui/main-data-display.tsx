import { useState } from 'react'
import type { Technology } from '../../catalog/site-profile-data'
import { SiteStatistics, SiteTechnologyOverview } from '../../catalog/site-profile-sections'
import { SiteAccessConditions } from '../../catalog/site-information'
import { Link } from '../../main/ui/actions'
import { categoricalPalettes } from '../../main/ui/categorical-colors'
import { SegmentedControl } from '../../main/ui/choices'
import { DescriptionList, HeatScore, Metric, Status, Table, Tag } from '../../main/ui/data-display'
import { TimeSeriesChart } from '../../main/ui/time-series-chart'
import { SectionHeader } from '../../main/ui/editorial'
import { YearEndObservations } from '../../yearbook/sections'
import { archiveSample } from './main-archives'
import { Specimen } from './main-specimen'
import styles from './main-data-display.module.scss'

const tones = [
  ['success', 'Available'], ['warning', 'Pending'], ['danger', 'Unavailable'], ['info', 'Updated'], ['neutral', 'Unknown'],
] as const

const entries = [
  { name: 'Community directory', collection: 'Websites and independent projects', status: tones[0], count: '1,284', updated: 'Jun 12, 2026', date: '2026-06-12' },
  { name: 'Game catalogue', collection: 'Games, demos and early releases', status: tones[3], count: '256', updated: 'Jun 11, 2026', date: '2026-06-11' },
  { name: 'Festival and convention archive', collection: 'Event archives and historical listings from community organizers', status: tones[1], count: '32', updated: 'Jun 8, 2026', date: '2026-06-08' },
] as const

const tableSizes = [{ value: 'default', label: 'Default' }, { value: 'compact', label: 'Compact' }] as const
const tableVariants = [{ value: 'plain', label: 'Plain' }, { value: 'striped', label: 'Striped' }] as const

const passive = { source: 'example.org', ruleset: 'web-passive-1', last_observed_at: '2026-12-06T10:30:00Z', observation_state: 'recent_observation' } as const
const observations: Technology[] = [
  { ...passive, kind: 'http', http_status: 200 },
  { ...passive, kind: 'tls', ruleset: 'gofurry-evidence-1', connection_tls_version: 'TLS 1.3' },
  { ...passive, kind: 'fingerprint', technology: 'cloudflare', category: 'edge_hosting', confidence: 'high', first_observed_at: '2026-12-02T10:30:00Z' },
  { ...passive, kind: 'fingerprint', technology: 'nextjs', category: 'framework', confidence: 'high', first_observed_at: '2026-12-03T10:30:00Z' },
  { ...passive, kind: 'fingerprint', technology: 'wordpress', category: 'cms', confidence: 'medium' },
  { ...passive, kind: 'fingerprint', technology: 'discourse', category: 'community', confidence: 'high' },
  { ...passive, kind: 'fingerprint', technology: 'nginx', category: 'server', confidence: 'medium' },
]
const sampleWindow = { window_start: '2026-12-01', window_end: '2026-12-07' } as const

const values = [65, 105, 80, null, 138, 124, 162]
const dates = values.map((_, day) => Date.UTC(2026, 10, day + 1))
const formatDate = (time: number) => new Date(time).toISOString().slice(0, 10)
const series = {
  title: 'Daily visits', scope: 'gallery', keyboardHint: 'Use the arrow keys to explore daily values.',
  dates, formatDate, formatValue: String, missing: 'No observation', countValues: true,
  tracks: [{ id: 'visits', name: 'Visits', color: 'blue' as const, values, width: 2 }],
  describe: (time: number) => ({ date: formatDate(time), rows: [{ label: 'Visits', value: String(values[dates.indexOf(time)] ?? '—') }] }),
}

export function DataDisplay() {
  return <Specimen id="data-display" title="Data display" description="Labels, figures, tables and a keyboard-accessible chart with missing observations."
    sources={ [['Component source', 'main/ui/data-display.tsx'], ['Styles', 'main/ui/data-display.module.scss'],
      ['Site statistics and observations', 'catalog/site-profile-sections.tsx'],
      ['TimeSeriesChart', 'main/ui/time-series-chart.tsx'], ['Year-end evidence rows', 'yearbook/sections.tsx']] }
    usage={`<Tag>Community</Tag>
<Tag palette="blue">Site</Tag>
<Status tone="success" variant="dot">Available</Status>
<HeatScore value={1234567} locale="en" />
<DescriptionList layout="horizontal" items={[{ label: 'Entries', value: '1,284', numeric: true }]} />
<Metric label="Median response" value={148} unit="ms" description="Over the last 7 days" />
<Table caption="Directory coverage" size="compact" variant="striped" minInlineSize="35rem">
  <thead><tr><th scope="col">Directory</th><th scope="col" data-align="numeric">Entries</th></tr></thead>
  <tbody><tr><th scope="row">Websites</th><td data-align="numeric">1,284</td></tr></tbody>
</Table>
<SiteStatistics stats={publishedSiteStats} locale="en" />
<SiteTechnologyOverview facts={publishedObservations} locale="en" />
<TimeSeriesChart {...series} />
<YearEndObservations document={publishedDocument} locale="en" />`}>
    <div className={styles.stage}>
      <TimeSeriesChart {...series} />
      <section aria-labelledby="display-labels">
        <SectionHeader id="display-labels" as="h3" variant="compact" title="Tag and status" />
        <div className={styles.examples}>
          <div>
            <h4>Tag</h4>
            <div className={styles.labels}>
              <Tag>Neutral</Tag>
              {categoricalPalettes.map(palette => <Tag key={palette} palette={palette}>{palette[0].toUpperCase() + palette.slice(1)}</Tag>)}
            </div>
          </div>
          <div>
            <h4>Status soft</h4>
            <div className={styles.labels}>
              {tones.map(([tone, label]) => <Status key={tone} tone={tone}>{label}</Status>)}
            </div>
          </div>
          <div>
            <h4>Status dot</h4>
            <div className={styles.labels}>
              {tones.map(([tone, label]) => <Status key={tone} tone={tone} variant="dot">{label}</Status>)}
            </div>
          </div>
          <div>
            <h4>Status text</h4>
            <div className={styles.labels}>
              {tones.map(([tone, label]) => <Status key={tone} tone={tone} variant="text">{label}</Status>)}
            </div>
          </div>
        </div>
      </section>

      <section aria-labelledby="display-heat-score">
        <SectionHeader id="display-heat-score" as="h3" variant="compact" title="Heat score" />
        <div className={styles.labels}>
          <HeatScore value={37} locale="en" />
          <HeatScore value={1920} locale="en" />
          <HeatScore value={1234567} locale="zh" />
          <HeatScore value={144115188076} locale="en" />
        </div>
      </section>

      <section aria-labelledby="display-details">
        <SectionHeader id="display-details" as="h3" variant="compact" title="Description list" />
        <div className={styles.pair}>
          <div className={styles.details}>
            <h4>Horizontal</h4>
            <DescriptionList items={[
              { label: 'Collection', value: 'Community directory' },
              { label: 'Source', value: <Link href="/sites/directory">GoFurry site directory</Link> },
              { label: 'Scope', value: 'English and Simplified Chinese listings from independent publishers and community organizers.' },
              { label: 'Entries', value: '1,284', numeric: true },
            ]} />
          </div>
          <div className={styles.panel}>
            <div className={styles.panelTitle}>
              <h4>Stacked</h4>
              <Status tone="info" variant="dot">Updated</Status>
            </div>
            <DescriptionList layout="stacked" size="compact" items={[
              { label: 'Collection', value: 'Festival and convention archive' },
              { label: 'Coverage', value: 'International events' },
            ]} />
            <Metric label="Listed events" value={32} size="compact" />
          </div>
        </div>
      </section>

      <section aria-labelledby="display-metrics">
        <SectionHeader id="display-metrics" as="h3" variant="compact" title="Metrics" />
        <div className={styles.metrics}>
          <Metric label="Listed sites" value="1,284" description="Across all categories" />
          <Metric label="Median response" value={148} unit="ms" description="Past 7 days" />
          <Metric label="With descriptions" value="97.4" unit="%" size="compact" />
        </div>
      </section>

      <DirectoryTable />
      <YearEndObservations document={archiveSample} locale="en" />
      <section className={styles.profileDemos} aria-labelledby="profile-display">
        <SectionHeader id="profile-display" as="h3" variant="compact" title="Site profile examples" />
        <SiteAccessConditions locale="en" access={{ content: 'public', registration: 'invite' }} />
        <SiteAccessConditions locale="zh" access={{ content: 'restricted', registration: 'open' }} />
        <SiteStatistics heading="h4" locale="zh" stats={{ ...sampleWindow, heat_score: 1217, total_detail_views: 28642,
          total_outbound_clicks: 12384, detail_views: 842, outbound_clicks: 384 }} />
        <SiteStatistics heading="h4" locale="en" stats={{ ...sampleWindow, total_detail_views: 1284, total_outbound_clicks: 0 }} />
        <SiteTechnologyOverview facts={observations} locale="en" heading="h4" initiallyOpen />
      </section>
    </div>
  </Specimen>
}

function DirectoryTable() {
  const [size, setSize] = useState<'default' | 'compact'>('default')
  const [variant, setVariant] = useState<'plain' | 'striped'>('plain')
  return <section aria-labelledby="display-table">
    <div className={styles.tableHeader}>
      <h3 id="display-table">Table</h3>
      <SegmentedControl label="Row density" choices={tableSizes} value={size} onChange={setSize} />
      <SegmentedControl label="Table style" choices={tableVariants} value={variant} onChange={setVariant} />
    </div>
    <Table size={size} variant={variant} caption="Sample directory coverage" minInlineSize="35rem">
      <thead>
        <tr>
          <th scope="col">Directory</th>
          <th scope="col">Collection</th>
          <th scope="col" className={styles.shortCell}>Status</th>
          <th scope="col" data-align="numeric">Entries</th>
          <th scope="col" className={styles.shortCell}>Last updated</th>
        </tr>
      </thead>
      <tbody>
        {entries.map(({ name, collection, status: [tone, label], count, updated, date }) => <tr key={name}>
          <th scope="row">{name}</th>
          <td>{collection}</td>
          <td className={styles.shortCell}><Status tone={tone} variant="dot">{label}</Status></td>
          <td data-align="numeric">{count}</td>
          <td className={styles.shortCell}><time dateTime={date}>{updated}</time></td>
        </tr>)}
      </tbody>
    </Table>
  </section>
}
