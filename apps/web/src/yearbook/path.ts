import { entityPath } from '../catalog/public-path'
import type { Locale } from '../locale-path'

export function yearbookPath(id: string, slug: string, year: number, locale: Locale) {
  return `${entityPath('sites', id, slug, locale)}/yearbook/${year}`
}

export const validYear = (value: unknown): value is number => typeof value === 'number' && Number.isInteger(value) && value >= 2000 && value <= 9998
