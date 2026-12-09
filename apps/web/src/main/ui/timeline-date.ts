import type { Locale } from '../../locale-path'

export type TimelinePrecision = 'day' | 'month' | 'quarter' | 'year'

export function formatTimelineDate(date: string, locale: Locale, precision: TimelinePrecision = 'day') {
  const day = new Date(date + 'T00:00:00Z')
  const year = day.getUTCFullYear()
  if (precision === 'quarter') {
    const quarter = Math.floor(day.getUTCMonth() / 3) + 1
    return locale === 'zh' ? `${year} 年第 ${quarter} 季度` : `Q${quarter} ${year}`
  }
  return new Intl.DateTimeFormat(locale === 'zh' ? 'zh-CN' : 'en', {
    timeZone: 'UTC', year: 'numeric',
    ...(precision !== 'year' && { month: 'short' }),
    ...(precision === 'day' && { day: 'numeric' }),
  }).format(day)
}
