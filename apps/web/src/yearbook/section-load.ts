import { readBudget } from '../catalog/read-budgets'
import { createServerFn } from '@tanstack/react-start'
import { getRequest, setResponseHeader } from '@tanstack/react-start/server'
import { readCatalogAPI } from '../catalog/read-api.server'
import type { Locale } from '../locale-path'
import { readMainContentPreference, type MainContentPreference } from '../preferences'
import { webConfig } from '../web-config.server'
import { changeCategories, yearbookSections, type YearbookSections } from './games-data'

import { siteChangeCategories, siteYearbookSections, type SiteYearbookSections } from './sites-data'
import type { YearbookChannel } from './channel-data'

export type Sections = { games: YearbookSections; sites: SiteYearbookSections }
const allowedSections: Record<YearbookChannel, readonly string[]> = { games: yearbookSections, sites: siteYearbookSections }
const allowedCategories: Record<YearbookChannel, readonly string[]> = { games: changeCategories, sites: siteChangeCategories }

type Edition = { year: number; locale: Locale; mode: MainContentPreference }
export type YearbookSelection = Edition & { snapshot: object }
type SectionInput = Edition & { channel: YearbookChannel; section: string; category?: string; after?: string }

export const readYearbookSection = createServerFn({ method: 'GET' }).validator((input: SectionInput) => {
  if (!input || !Object.hasOwn(allowedSections, input.channel) || !allowedSections[input.channel].includes(input.section) || !['en', 'zh'].includes(input.locale) ||
      !Number.isInteger(input.year) || input.year < 1 || input.year > new Date().getUTCFullYear() ||
      (input.category !== undefined && (input.section !== 'changes' || !allowedCategories[input.channel].includes(input.category))) ||
      (input.after !== undefined && (typeof input.after !== 'string' || input.after.length > 256))) {
    throw new Error('Invalid yearbook request')
  }
  return input
}).handler(async ({ data }) => {
  const config = webConfig()
  setResponseHeader('Cache-Control', 'private, no-store')
  if (readMainContentPreference() !== data.mode) throw new Error('Yearbook content preference changed')
  const url = new URL(`/api/v1/${data.channel}/yearbook/${data.section}`, config.api_origin)
  url.search = new URLSearchParams({ year: String(data.year).padStart(4, '0'), locale: data.locale }).toString()
  if (data.category) url.searchParams.set('category', data.category)
  if (data.after) url.searchParams.set('after', data.after)
  const response = await readCatalogAPI(url, AbortSignal.any([getRequest().signal, AbortSignal.timeout(readBudget.yearbook)]))
  if (!response.ok) {
    await response.body?.cancel()
    throw new Error('Yearbook section unavailable')
  }
  return await response.json() as YearbookSections[keyof YearbookSections] | SiteYearbookSections[keyof SiteYearbookSections]
})
