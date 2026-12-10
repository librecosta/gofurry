import type { Locale } from '../locale-path'
import type { OperatingStatus } from '../navigation/contracts'

export type SiteIdentity = { public_id: string; slug: string; name: string; locale: Locale }
export type SiteYearbookEntry = SiteIdentity & {
  category?: string; operating: OperatingStatus; logo_url?: string; at: string; year: number; edition?: 'current' | 'published'
}
type Page<T> = { total: number; items: T[]; after?: string }
export const siteChangeCategories = ['operating', 'address', 'technical'] as const
export type SiteChangeCategory = typeof siteChangeCategories[number]
export type SiteChangeValue = string | number | null | { version: string | null; expires: string | null }
export type SiteYearbookChange = SiteIdentity & {
  id: string; at: string; category: SiteChangeCategory; kind: string; effective_on: string | null; confirmed_at: string | null
  egress: string | null; record_type: string | null; before: SiteChangeValue; after: SiteChangeValue
}
export const siteCapabilities = ['web.http', 'web.dns', 'web.tls', 'web.rdap'] as const
export type Infrastructure = {
  sites: number; https: number; verified_tls: number; tls_observed: number; tls_versions: Record<string, number>
  technology_sites: number; technologies: Record<string, Record<string, number>>; domain_suffixes: Record<string, number>
  rdap_sites: number; registrars: Record<string, { name: string; sites: number }>
}
export type SiteRank = SiteIdentity & { value: number; logo_url?: string }
export type SiteYearbookSections = {
  discoveries: Page<SiteYearbookEntry>
  archives: Page<SiteYearbookEntry>
  landscape: { sites: number; categories: Record<string, number>; operating: Record<string, number> }
  infrastructure: Infrastructure
  observation: Partial<Record<typeof siteCapabilities[number], { sites: number; site_days: number; from: string; through: string }>>
  changes: Page<SiteYearbookChange> & { sites: number }
  attention: { views: number | null; clicks: number | null; view_leaders: SiteRank[]; click_leaders: SiteRank[] }
}
export const siteYearbookSections = ['discoveries', 'archives', 'landscape', 'infrastructure', 'observation', 'changes', 'attention'] as const satisfies (keyof SiteYearbookSections)[]
