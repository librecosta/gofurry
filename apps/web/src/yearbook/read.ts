import { validYear } from './path'
import { webConfig } from '../web-config.server'
import { readCatalogAPI } from '../catalog/read-api.server'
import { createServerFn } from '@tanstack/react-start'
import { setResponseStatus } from '@tanstack/react-start/server'
import { isPublicID } from '../catalog/detail-server'
import { publicOrigin } from '../catalog/public-origin.server'
import type { Locale, Region } from '../locale-path'
import type { OperatingStatus } from '../navigation/contracts'

export type Name = { locale: Locale; name: string }
export type FactKind = 'technology' | 'domain' | 'http' | 'dns' | 'tls' | 'rdap'
export type ObservedFact = {
  kind: FactKind; value: string; previous?: string; host: string; capability: string; vantage: string; dimension?: string;
  ruleset: string; evidence: string; signals?: string[]; confidence: 'high' | 'medium' | 'low' | 'verified';
  detected: string; observed: string; reference: string; prior_known?: boolean
}
export type OperatingFact = { kind: 'operating'; value: OperatingStatus; previous: OperatingStatus; reference: string;
  evidence: 'editorial_confirmation'; operating: { effective_on?: string; confirmed_at: string } }
export type Fact = ObservedFact | OperatingFact
export type Coverage = {
  period_start: string; period_end: string; recorded_from: string; recorded_to: string; days: number; period_days: number;
  partial_year: boolean; months: number[]; unknown: { from: string; to: string }[];
  sources: { host: string; capability: string; scopes: number; regions?: string[] }[]; sources_omitted: number
}
export type Snapshot = {
  public_id: string; slug: string; year: number; current_names: Name[];
  document: { algorithm: number; names: Name[]; coverage: Coverage; timeline: Fact[]; year_end: ObservedFact[]; timeline_omitted: number; year_end_omitted: number }
} & ( { edition: 'published'; revision: number; published_at: string }
  | { edition: 'current'; updated_at: string; recorded_through: string } )
type Input = { id: string; year: number; region: Region }
type Read = { state: 'missing' } | { state: 'unavailable' } | { state: 'available'; snapshot: Snapshot; origin: string }

const localeOK = (value: unknown): value is Locale => value === 'en' || value === 'zh'
const date = (value: unknown) => typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value)
const instant = (value: unknown) => typeof value === 'string' && /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}Z$/.test(value)
const bounded = (value: unknown, limit: number): value is string => typeof value === 'string' && value.length > 0 && value.length <= limit
const count = (value: unknown, max: number): value is number => typeof value === 'number' && Number.isInteger(value) && value >= 0 && value <= max
const namesOK = (names: unknown): names is Name[] => Array.isArray(names) && names.length <= 2 &&
  names.every(n => n && localeOK(n.locale) && bounded(n.name, 320)) && new Set(names.map(n => n.locale)).size === names.length

function factsOK(facts: unknown, max: number, operating: boolean): facts is Fact[] {
  return Array.isArray(facts) && facts.length <= max && facts.every(f => f && (f.kind === 'operating'
    ? operating && ['active', 'suspended', 'read_only', 'closed'].includes(f.previous) &&
      ['active', 'suspended', 'read_only', 'closed'].includes(f.value) && f.value !== f.previous &&
      /^[a-f0-9]{20}$/.test(f.reference) && f.evidence === 'editorial_confirmation' && instant(f.operating?.confirmed_at) &&
      (f.operating.effective_on === undefined || date(f.operating.effective_on))
    :
    ['technology', 'domain', 'http', 'dns', 'tls', 'rdap'].includes(f.kind) &&
    ['high', 'medium', 'low', 'verified'].includes(f.confidence) && /^[a-f0-9]{20}$/.test(f.reference) &&
    bounded(f.value, 253) && bounded(f.host, 253) && bounded(f.capability, 12) && bounded(f.vantage, 96) &&
    bounded(f.ruleset, 96) && bounded(f.evidence, 96) && instant(f.detected) && instant(f.observed) &&
    (f.previous === undefined || bounded(f.previous, 253)) &&
    (f.dimension === undefined || bounded(f.dimension, 8)) &&
    (f.prior_known === undefined || typeof f.prior_known === 'boolean') &&
    (f.signals === undefined || Array.isArray(f.signals) && f.signals.length <= 3 && f.signals.every((s: unknown) => bounded(s, 96)))))
}

function decode(value: unknown, input: Input): Snapshot {
  if (!value || typeof value !== 'object') throw new Error('Invalid yearbook')
  const y = value as Snapshot
  const d = y.document
  const c = d?.coverage
  const current = y.edition === 'current'
  const yearStart = `${input.year}-01-01`
  const end = current && date(y.recorded_through) && y.recorded_through.startsWith(`${input.year}-`)
    ? Date.parse(y.recorded_through) + 86400000 : NaN
  const periodOK = current
    ? Number.isFinite(end) && c?.period_start === yearStart && c?.period_end === new Date(end).toISOString().slice(0, 10) &&
      c?.period_days === (end - Date.parse(yearStart)) / 86400000
    : c && [365, 366].includes(c.period_days)
  if (y.public_id !== input.id || y.year !== input.year || !bounded(y.slug, 80) || !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(y.slug) ||
    !(current ? instant(y.updated_at) && y.updated_at.slice(0, 10) === y.recorded_through
      : y.edition === 'published' && count(y.revision, 2147483647) && y.revision > 0 && instant(y.published_at)) ||
    !namesOK(y.current_names) ||
    ![1, 2, 3].includes(d?.algorithm) || !namesOK(d.names) || !d.names.length || !factsOK(d.timeline, 40, d.algorithm === 3) || !factsOK(d.year_end, 24, false) ||
    !count(d.timeline_omitted, 12288) || !count(d.year_end_omitted, 8192) || !c || !date(c.period_start) || !date(c.period_end) ||
    !date(c.recorded_from) || !date(c.recorded_to) || !count(c.days, c.period_days) || c.days === 0 || !periodOK || typeof c.partial_year !== 'boolean' ||
    !Array.isArray(c.months) || c.months.length !== 12 || !c.months.every(mask => count(mask, 0x7fffffff)) ||
    !Array.isArray(c.unknown) || c.unknown.length > 183 || !c.unknown.every(r => r && date(r.from) && date(r.to)) ||
    !Array.isArray(c.sources) || c.sources.length > 24 || !c.sources.every(s => s && bounded(s.host, 253) && bounded(s.capability, 12) && count(s.scopes, 4096) &&
      (s.regions === undefined || Array.isArray(s.regions) && s.regions.every(region => bounded(region, 35)))) ||
    !count(c.sources_omitted, 4096)) throw new Error('Invalid yearbook')
  return y
}

async function readBounded(response: Response) {
  const reader = response.body?.getReader()
  if (!reader) throw new Error('Missing yearbook')
  const decoder = new TextDecoder('utf-8', { fatal: true })
  const parts: string[] = []
  let size = 0
  try {
    for (;;) {
      const { done, value } = await reader.read()
      if (done) break
      size += value.byteLength
      if (size > 70 * 1024) throw new Error('Yearbook exceeds its public bound')
      parts.push(decoder.decode(value, { stream: true }))
    }
    return JSON.parse(parts.join('') + decoder.decode()) as unknown
  } finally {
    await reader.cancel()
  }
}

export const readYearbook = createServerFn({ method: 'GET' }).validator((input: Input) => {
  if (!input || typeof input.id !== 'string' || !isPublicID(input.id) || !validYear(input.year) ||
    (input.region !== 'CN' && input.region !== 'INTL')) throw new Error('Invalid yearbook request')
  return input
}).handler(async ({ data }): Promise<Read> => {
  try {
    if ((webConfig().region) !== data.region) throw new Error('Region mismatch')
    const url = new URL(`/api/v1/sites/${data.id}/yearbooks/${data.year}`, webConfig().api_origin)
    const response = await readCatalogAPI(url, AbortSignal.timeout(3000))
    if (response.headers.get('x-gofurry-region') !== data.region || response.headers.get('x-gofurry-content-mode') !== 'SFW') {
      await response.body?.cancel()
      throw new Error('API deployment mismatch')
    }
    if (response.status !== 200) {
      await response.body?.cancel()
      if (response.status === 404) return { state: 'missing' }
      throw new Error('Yearbook unavailable')
    }
    return { state: 'available', snapshot: decode(await readBounded(response), data), origin: publicOrigin() }
  } catch {
    setResponseStatus(503)
    return { state: 'unavailable' }
  }
})
