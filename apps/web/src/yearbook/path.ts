import { entityPath } from '../catalog/public-path'
import type { Locale, Region } from '../locale-path'

export function yearbookPath(id: string, slug: string, year: number, locale: Locale, region: Region) {
  return `${entityPath('sites', id, slug, locale, region)}/yearbook/${year}`
}

export const validYear = (value: unknown): value is number => typeof value === 'number' && Number.isInteger(value) && value >= 2000 && value <= 9998
