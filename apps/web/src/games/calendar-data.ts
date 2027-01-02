import type { Locale } from '../locale-path'
import type { TimelinePrecision } from '../main/ui/timeline-date'
import type { PublicGalleryItem } from './profile-data'

export const calendarViews = ['month', 'quarter', 'year'] as const
export const calendarPreviewLimits = { quarter: 6, year: 3 } as const
export const calendarKinds = ['all', 'games', 'events'] as const
export type CalendarView = typeof calendarViews[number]
export type CalendarKind = typeof calendarKinds[number]
export type CalendarSearch = { year?: number; month?: number; quarter?: number; kind?: CalendarKind }
export type CalendarScope = { locale: Locale; mode: 'SFW' | 'NSFW' }
type LocalizedText = { locale: Locale; name: string; summary?: string; description?: string }
export type CalendarGame = {
  public_id: string
  slug: string
  text: LocalizedText
  phase: 'released' | 'early_access' | 'upcoming' | 'upcoming_overdue' | 'upcoming_tba'
  day?: string
  early_access: boolean
  chronology?: { precision: TimelinePrecision; window_start: string; window_end: string }
  cover?: PublicGalleryItem
}
export type CalendarEvent = {
  public_id: string
  text: LocalizedText
  category: 'game_jam' | 'festival' | 'community'
  organizer: string
  format: 'online' | 'offline' | 'hybrid'
  location?: string
  official_url?: string
  time_zone: string
  all_day: boolean
  start_date: string
  end_date: string
  start_at?: string
  end_at?: string
  time_status: 'upcoming' | 'ongoing' | 'ended'
  cancelled: boolean
  cover_url?: string
}
export type CalendarReport = {
  from: string
  until: string
  as_of: string
  dated_games: (CalendarGame & { day: string })[]
  windowed_games: (CalendarGame & { chronology: NonNullable<CalendarGame['chronology']> })[]
  events: CalendarEvent[]
}
export type CalendarTBA = { items: CalendarGame[]; next?: string }

export function parseCalendarSearch(value: Record<string, unknown>): CalendarSearch {
  const digits = (raw: unknown) => typeof raw === 'number' || typeof raw === 'string' ? String(raw) : ''
  const year = digits(value.year)
  const month = digits(value.month)
  const quarter = digits(value.quarter)
  const kind = calendarKinds.find(item => item === value.kind)
  return {
    ...(/^\d{1,4}$/.test(year) && Number(year) >= 1 && Number(year) <= 9998 ? { year: Number(year) } : {}),
    ...(/^(?:[1-9]|1[0-2])$/.test(month) ? { month: Number(month) } : /^[1-4]$/.test(quarter) ? { quarter: Number(quarter) } : {}),
    ...(kind && kind !== 'all' ? { kind } : {}),
  }
}

export function viewOf(search: CalendarSearch): CalendarView {
  return search.month ? 'month' : search.quarter ? 'quarter' : search.year ? 'year' : 'month'
}

export const calendarDay = (instant: string | Date) => new Date(instant).toISOString().slice(0, 10)
export const dayDate = (day: string) => new Date(day + 'T00:00:00Z')
export function addDays(day: string, count: number) {
  const d = dayDate(day)
  d.setUTCDate(d.getUTCDate() + count)
  return calendarDay(d)
}
export function addMonths(day: string, count: number) {
  const d = dayDate(day)
  d.setUTCMonth(d.getUTCMonth() + count, 1)
  return calendarDay(d)
}

export function rangeSearch(day: string, view: CalendarView, kind?: CalendarKind): CalendarSearch {
  const [year, month] = day.split('-')
  return { year: Number(year), ...(view === 'month' ? { month: Number(month) }
    : view === 'quarter' ? { quarter: Math.ceil(Number(month) / 3) } : {}),
    ...(kind && kind !== 'all' ? { kind } : {}) }
}

export const overlaps = (event: CalendarEvent, from: string, until: string) =>
  event.start_date < until && event.end_date > from

export function monthWeeks(from: string, until: string) {
  const offset = (dayDate(from).getUTCDay() + 6) % 7
  const weeks: string[][] = []
  for (let first = addDays(from, -offset); first < until; first = addDays(first, 7)) {
    weeks.push(Array.from({ length: 7 }, (_, index) => addDays(first, index)))
  }
  return weeks
}

export function weekEventSegments(events: CalendarEvent[], week: string[], from: string, until: string) {
  const start = week[0] < from ? from : week[0]
  const weekEnd = addDays(week[6], 1)
  const end = weekEnd > until ? until : weekEnd
  const occupiedUntil: number[] = []
  return events.filter(event => overlaps(event, start, end))
    .sort((a, b) => a.start_date.localeCompare(b.start_date) || b.end_date.localeCompare(a.end_date))
    .map(event => {
      const startIndex = week.findIndex(day => day >= start && day >= event.start_date)
      const endIndex = week.findIndex(day => day >= end || day >= event.end_date)
      const endColumn = endIndex === -1 ? 8 : endIndex + 1
      const available = occupiedUntil.findIndex(column => column <= startIndex + 1)
      const lane = available === -1 ? occupiedUntil.length : available
      occupiedUntil[lane] = endColumn
      return { event, lane, startColumn: startIndex + 1, endColumn }
    })
}
