import { useState } from 'react'
import { SegmentedControl } from '../../main/ui/choices'
import { CoverageCalendar } from '../../main/ui/archive'
import { yearbookCopy } from '../../yearbook/messages'
import { ArchiveCoverage, RecordedChanges, YearEndObservations, YearInReview } from '../../yearbook/sections'
import type { Fact, Snapshot } from '../../yearbook/read'
import { Specimen } from './main-specimen'
import styles from './main-data-display.module.scss'

const observations = [
  {
    kind: 'technology', value: 'cloudflare', capability: 'web.http', evidence: 'verified_observation',
    detected: '2024-02-29T12:00:00Z', observed: '2024-12-31T09:00:00Z',
    confidence: 'high', signals: ['header.cf_ray'], ruleset: 'web-passive-1',
    reference: 'a4c1e993024f166d5311', host: 'example.org', vantage: 'hk',
  },
  {
    kind: 'tls', value: '5c9bdfe873da16f2', previous: 'a9d135c7a90e7429', capability: 'web.tls',
    evidence: 'verified_observation', confidence: 'verified', ruleset: 'gofurry-evidence-1',
    detected: '2024-12-18T08:00:00Z', observed: '2024-12-31T11:00:00Z',
    reference: 'b4c1e993024f166d5311', host: 'example.org', vantage: 'cn',
  },
  {
    kind: 'dns', value: '1b902ed058a33a0c', previous: '86f4d58008843071', capability: 'web.dns', dimension: 'A',
    evidence: 'verified_observation', confidence: 'verified', ruleset: 'gofurry-evidence-1',
    detected: '2024-12-08T08:00:00Z', observed: '2024-12-31T11:00:00Z',
    reference: 'c4c1e993024f166d5311', host: 'example.org', vantage: 'hk',
  },
] satisfies Fact[]

export const archiveSample: Snapshot['document'] = {
  algorithm: 1, names: [{ locale: 'en', name: 'Example archive' }, { locale: 'zh', name: '年鉴示例' }],
  coverage: { period_start: '2024-01-01', period_end: '2025-01-01', recorded_from: '2024-02-29',
    recorded_to: '2024-12-31', days: 51, period_days: 366, partial_year: true,
    months: [0, 1 << 28, 0, 0, 0, 0, 0, 0, 0, 0, 0x3fffffff, 0x7ffff001],
    unknown: [{ from: '2024-01-01', to: '2024-02-28' }, { from: '2024-03-01', to: '2024-10-31' },
      { from: '2024-12-02', to: '2024-12-12' }],
    sources: [
      { host: 'example.org', capability: 'web.http', scopes: 3, regions: ['cn', 'hk'] },
      { host: 'example.org', capability: 'web.tls', scopes: 1, regions: ['cn'] },
      { host: 'example.org', capability: 'web.dns', scopes: 2, regions: ['cn', 'hk'] },
      { host: 'archive.example.org', capability: 'web.rdap', scopes: 1, regions: ['hk'] },
    ],
    sources_omitted: 0,
  },
  timeline: [...observations, { ...observations[2], reference: 'd4c1e993024f166d5311', vantage: 'cn' }]
    .map(fact => ({ ...fact, observed: fact.detected })),
  year_end: observations, timeline_omitted: 0, year_end_omitted: 0,
}
const languages = [{ value: 'en', label: 'English' }, { value: 'zh', label: '简体中文' }] as const

export function Archives() {
  const [locale, setLocale] = useState<'en' | 'zh'>('en')
  return <Specimen id="archives" title="Archives" description="Coverage details, monthly changes and evidence in a sample leap year."
    sources={ [['Calendar and timeline', 'main/ui/archive.tsx'], ['Archive sections', 'yearbook/sections.tsx'],
      ['Striped table', 'main/ui/data-display.tsx']] }
    usage={`<ArchiveCoverage year={year} data={coverage} locale="en" through={recordedThrough} />
<RecordedChanges document={publishedDocument} locale="en" />
<YearEndObservations document={publishedDocument} locale="en" />`}>
    <div className={styles.stage}>
      <SegmentedControl label="Language" choices={languages} value={locale} onChange={value => setLocale(value === 'zh' ? 'zh' : 'en')} />
      <YearInReview document={archiveSample} locale={locale} />
      <ArchiveCoverage data={archiveSample.coverage} locale={locale} year={2024} />
      <RecordedChanges document={archiveSample} locale={locale} />
      <YearEndObservations document={archiveSample} locale={locale} />
      <h3>{yearbookCopy[locale].inProgress}</h3>
      <CoverageCalendar year={2024} months={archiveSample.coverage.months} locale={locale} through="2024-02-29" />
    </div>
  </Specimen>
}
