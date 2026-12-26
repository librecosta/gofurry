import type { Locale } from '../../../i18n/preferences'

export function bytes(n: number, locale: Locale) {
  const unit = n >= 1e9 ? 'gigabyte' : n >= 1e6 ? 'megabyte' : n >= 1e3 ? 'kilobyte' : 'byte'
  const divisor = n >= 1e9 ? 1e9 : n >= 1e6 ? 1e6 : n >= 1e3 ? 1e3 : 1
  return new Intl.NumberFormat(locale, { style: 'unit', unit, maximumFractionDigits: 2 }).format(n / divisor)
}
