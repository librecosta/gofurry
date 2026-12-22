import type { Locale, LayoutPreferences } from './preferences'

export function clockText(date: Date, locale: Locale, format: LayoutPreferences['clockFormat']) {
  // Recreate formatters on each minute so a local timezone change takes effect.
  const language = locale === 'zh' ? 'zh-CN' : 'en-US'
  const hours = format === '12h'
  const time = new Intl.DateTimeFormat(language, {
    hour: hours ? 'numeric' : '2-digit', hourCycle: hours ? 'h12' : 'h23', minute: '2-digit',
  }).format(date)
  const calendar = (year: boolean) => new Intl.DateTimeFormat(language, {
    year: year ? 'numeric' : undefined, month: 'short', day: 'numeric', weekday: locale === 'zh' ? 'long' : 'short',
  }).format(date).replace('日星期', '日 星期')
  return { time, full: calendar(true), short: calendar(false) }
}
