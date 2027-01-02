import { createServerFn } from '@tanstack/react-start'
import { getRequest, setResponseHeader, setResponseStatus } from '@tanstack/react-start/server'
import { readCatalogAPI } from '../catalog/read-api.server'
import { readBudget } from '../catalog/read-budgets'
import { publicOrigin } from '../catalog/public-origin.server'
import { localizedPath, type Locale } from '../locale-path'
import { readMainContentPreference } from '../preferences'
import { webConfig } from '../web-config.server'
import type { Game } from './data'
import type { Country } from './markets'

export const chartSize = 50
export const views = ['players', 'discount', 'released', 'rising'] as const
export type View = typeof views[number]
export type ChartRow = Pick<Game, 'public_id' | 'slug' | 'cover' | 'localizations'> & {
  position: number
  peak?: number
  average?: number
  released?: string
  quote?: Game['price_summary']
  free?: boolean
  previous?: number
  recent?: number
  growth?: number
  trend?: (number | null)[]
}
export type Chart = { items: ChartRow[]; total: number; as_of: string; market?: Country }
export type ChartQuery = { view: View; page: number; q: string }
export const rankingPath = (locale: Locale) => localizedPath('/games/rankings', locale)

export function chartQuery(raw: Record<string, unknown>): ChartQuery {
  const view = views.find(key => key === raw.view) ?? 'players'
  const page = Number(raw.page)
  const q = String(raw.q ?? '').trim()
  return { view, page: Number.isSafeInteger(page) && page > 0 && page <= Math.floor(0x7fffffff / chartSize) ? page : 1,
    q: /[\p{Cc}\uFFFD]/u.test(q) ? '' : [...q].slice(0, 100).join('') }
}

type Input = ChartQuery & { locale: Locale; preview?: boolean }

export const readChart = createServerFn({ method: 'GET' }).validator((input: Input) => {
  if (!input || !['zh','en'].includes(input.locale) || !views.includes(input.view)) throw new Error('Invalid chart')
  return { ...chartQuery(input), locale: input.locale, preview: input.preview === true }
}).handler(async ({ data }) => {
  const { locale, view, page, q } = data
  const url = new URL('/api/v1/games/rankings', webConfig().api_origin)
  url.search = new URLSearchParams({ locale, view, page: String(page) }).toString()
  if (q) url.searchParams.set('q', q)
  setResponseHeader('Cache-Control', 'private, no-store')
  let chart: Chart | null = null
  try {
    const response = await readCatalogAPI(url, AbortSignal.any([getRequest().signal, AbortSignal.timeout(readBudget.catalog)]))
    if (!response.ok) {
      await response.body?.cancel()
      throw new Error('Rankings unavailable')
    }
    const result = await response.json() as Chart
    if (data.preview) result.items = result.items.slice(0, 10)
    chart = result
  } catch {
    if (!data.preview) setResponseStatus(503)
  }
  return { chart, locale, view, page, q, origin: publicOrigin(), contentMode: readMainContentPreference() }
})
