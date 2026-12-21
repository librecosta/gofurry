import type { Locale } from '../locale-path'
import { LegalReading } from './legal-reading'
import { termsEn } from './terms-en'
import { termsZh } from './terms-zh'

export const termsUpdatedOn = '2026-12-22'

export function Terms({ locale }: { locale: Locale }) {
  return <LegalReading locale={locale} updatedOn={termsUpdatedOn} sections={locale === 'zh' ? termsZh : termsEn} />
}
