import type { Locale } from '../../i18n/preferences'
import type { Totals } from './folders/order'
import { bytes } from './uploads/bytes'
export function countText(count: number, locale: Locale) {
  return (
    new Intl.NumberFormat(locale).format(count) +
    (locale === 'zh' ? ' 张' : count === 1 ? ' image' : ' images')
  )
}
export function summaryText(data: Totals, locale: Locale) {
  return countText(data.total_count, locale) + ' · ' + bytes(data.total_bytes, locale)
}
