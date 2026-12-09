import { localizedPath } from '../locale-path'
import type { Locale, Region } from '../locale-path'

const publicID = /^[0123456789abcdefghjkmnpqrstvwxyz]{16}$/

export function isPublicID(value: string) { return value.length === 16 && publicID.test(value) }

export function entityPath(kind: 'sites' | 'games', id: string, slug: string, locale: Locale, region: Region) {
  return localizedPath(`/${kind}/${id}/${slug}`, locale, region)
}
