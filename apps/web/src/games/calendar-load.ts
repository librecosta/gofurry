import { readBudget } from '../catalog/read-budgets'
import { calendarCopy as messages } from './calendar-messages'
import { withCampaign } from '../catalog/campaign'
import { notFound, redirect } from '@tanstack/react-router'
import { createServerFn } from '@tanstack/react-start'
import { getRequest, setResponseHeader, setResponseStatus } from '@tanstack/react-start/server'
import { isPublicID } from '../catalog/public-path'
import { errorHead, websiteMetadata } from '../catalog/metadata'
import { publicOrigin } from '../catalog/public-origin.server'
import { readCatalogAPI } from '../catalog/read-api.server'
import { defaultLocale, localizedPath, type Locale } from '../locale-path'
import { readMainContentPreference } from '../preferences'
import { webConfig } from '../web-config.server'
import { calendarPreviewLimits, parseCalendarSearch, viewOf, type CalendarEvent, type CalendarReport, type CalendarScope, type CalendarSearch, type CalendarTBA } from './calendar-data'

type Result = { state: 'ready'; report: CalendarReport; origin: string; mode: CalendarScope['mode'] } | { state: 'unavailable' }
export type CalendarPageData = Result & { locale: Locale; search: CalendarSearch; filtered: boolean }
const calendarPath = (locale: Locale) => localizedPath('/games/calendar', locale)

function apiCalendarSearch(search: CalendarSearch, locale: Locale) {
  const query = new URLSearchParams({ locale })
  if (search.year) query.set('year', String(search.year).padStart(4, '0'))
  if (search.month) query.set('month', String(search.month))
  if (search.quarter) query.set('quarter', String(search.quarter))
  if (search.kind) query.set('kind', search.kind)
  return query
}

async function readCalendarResource<T>(resource: string, query: URLSearchParams, allowMissing = false): Promise<T | null> {
  const url = new URL('/api/v1/games/' + resource, webConfig().api_origin)
  url.search = query.toString()
  const response = await readCatalogAPI(url, AbortSignal.any([getRequest().signal, AbortSignal.timeout(readBudget.catalog)]))
  if (!response.ok) {
    await response.body?.cancel()
    if (allowMissing && response.status === 404) return null
    throw new Error('Game calendar resource unavailable')
  }
  return await response.json() as T
}

const readCalendarPage = createServerFn({ method: 'GET' }).validator((data: { locale: Locale; search: CalendarSearch }) => {
  if (data?.locale !== 'zh' && data?.locale !== 'en') throw new Error('Invalid calendar locale')
  return { locale: data.locale, search: parseCalendarSearch(data.search ?? {}) }
}).handler(async ({ data }): Promise<Result> => {
  const mode = readMainContentPreference()
  try {
    const query = apiCalendarSearch(data.search, data.locale)
    const report = await readCalendarResource<CalendarReport>('calendar', query)
    if (!report) throw new Error('Missing calendar')
    const view = viewOf(data.search)
    if (view !== 'month') {
      // The API orders releases by day. Later covers cannot reach a month's preview, even without events.
      const counts = new Map<string, number>()
      for (const game of report.dated_games) {
        const month = game.day.slice(0, 7)
        const count = (counts.get(month) ?? 0) + 1
        counts.set(month, count)
        if (count > calendarPreviewLimits[view]) delete game.cover
      }
    }
    return { state: 'ready', report, mode, origin: publicOrigin() }
  } catch {
    setResponseStatus(503)
    return { state: 'unavailable' }
  }
})

type Extra = CalendarScope & ({ resource: 'event'; id: string } | { resource: 'tba'; after?: string } | { resource: 'review'; year: number })
export const readCalendarExtra = createServerFn({ method: 'GET' }).validator((input: Extra) => {
  if ((input?.locale !== 'zh' && input?.locale !== 'en') || (input.mode !== 'SFW' && input.mode !== 'NSFW')) {
    throw new Error('Invalid calendar scope')
  }
  switch (input.resource) {
    case 'event': if (typeof input.id === 'string' && isPublicID(input.id)) return input; break
    case 'tba': if (input.after === undefined || typeof input.after === 'string' && /^(?:NSFW~)?[0123456789abcdefghjkmnpqrstvwxyz]{16}$/.test(input.after)) return input; break
    case 'review': if (Number.isInteger(input.year) && input.year >= 1 && input.year <= new Date().getUTCFullYear()) return input; break
  }
  throw new Error('Invalid calendar resource')
}).handler(async ({ data }) => {
  setResponseHeader('Cache-Control', 'private, no-store')
  if (readMainContentPreference() !== data.mode) throw new Error('Calendar content preference changed')
  const query = new URLSearchParams({ locale: data.locale })
  switch (data.resource) {
    case 'event': return { resource: data.resource, event: await readCalendarResource<CalendarEvent>('events/' + data.id, query, true) }
    case 'tba': {
      if (data.after) query.set('after', data.after)
      const page = await readCalendarResource<CalendarTBA>('calendar/tba', query)
      if (!page) throw new Error('Missing calendar page')
      return { resource: data.resource, page }
    }
    case 'review': {
      const report = await readCalendarResource<CalendarReport>('calendar', apiCalendarSearch({ year: data.year, kind: 'events' }, data.locale))
      return { resource: data.resource, events: report?.events.filter(event => event.time_status === 'ended' && !event.cancelled) ?? [] }
    }
  }
})

export async function loadCalendar(language: string | undefined, pathname: string, search: CalendarSearch,
  signal: AbortSignal, rawQuery: string): Promise<CalendarPageData> {
  if (language !== undefined && language !== 'zh' && language !== 'en') throw notFound()
  const locale = language ?? defaultLocale()
  const path = calendarPath(locale)
  if (pathname !== path) {
    const query = apiCalendarSearch(search, locale)
    query.delete('locale')
    throw redirect({ href: withCampaign(path + (query.toString() ? '?' + query : ''), rawQuery), statusCode: 301, headers: { 'Cache-Control': 'no-store' } })
  }
  const criteria = parseCalendarSearch(search)
  return { ...await readCalendarPage({ data: { locale, search: criteria }, signal }), locale, search: criteria, filtered: Object.keys(criteria).length > 0 }
}

export function calendarHead(page?: CalendarPageData) {
  if (!page) return {}
  const { locale } = page
  if (page.state !== 'ready') return errorHead(locale, page.state)
  const zh = locale === 'zh'
  return websiteMetadata({
    locale, url: new URL(calendarPath(locale), page.origin).href,
    filtered: page.filtered, collection: true,
    title: zh ? '游戏发行日历 - GoFurry' : 'Game Release Calendar - GoFurry',
    description: messages[locale].description,
    keywords: zh ? ['游戏日历', '游戏发行', '游戏活动'] : ['game calendar', 'game releases', 'events'],
  })
}

export function calendarHeaders(page?: CalendarPageData): Record<string, string> {
  if (page?.state !== 'ready') return { 'Cache-Control': 'no-store' }
  return {
    'Cache-Control': page.mode === 'NSFW' ? 'private, no-store' : 'public, max-age=0, must-revalidate',
    Vary: 'Cookie',
  }
}
