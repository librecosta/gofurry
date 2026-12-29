import { request } from '@gofurry/account/client'
import type { Totals } from '../folders/order'
import type { Picture } from './images'

export const endpoint = 'gallery/images'
export type Page = { appendedAt?: number; members?: string[]; images: Picture[]; next_cursor: string | null }
type Query = {
  key: string
  folder: string | null
  tag: string
  size: number
  cursor?: string
  page?: number
  includeStats: boolean
  signal: AbortSignal
}

// A page and its totals always describe the same scope. Sorting, sizing and
// cursor boundaries are deliberately excluded from the cached statistics.
export async function imagePage({ key, folder, tag, size, cursor, page, includeStats, signal }: Query) {
  const query = new URLSearchParams(key)
  if (folder) query.set('folder', folder)
  if (cursor) query.set('cursor', cursor)
  query.set('limit', String(size))
  function read(number: number | undefined, stats: boolean) {
    if (number) query.set('page', String(number))
    if (stats) query.set('include_stats', 'true')
    else query.delete('include_stats')
    return request<Page & Partial<Totals>>(endpoint + '?' + query, {
      headers: { 'X-GoFurry-Session': tag },
      signal,
    })
  }
  let number = page
  let data = await read(number, includeStats)
  // A concurrent delete can invalidate a page. Recount once, then jump
  // directly to the last valid page without walking intermediate cursors.
  if (!signal.aborted && !includeStats && page && !data.images.length && data.total_count == null) {
    number = 1
    data = await read(number, true)
  }
  let totals: Totals | undefined
  if (data.total_count != null && data.total_bytes != null) {
    totals = { total_count: data.total_count, total_bytes: data.total_bytes }
    if (page) {
      const legal = Math.min(page, Math.max(1, Math.ceil(data.total_count / size)))
      if (!signal.aborted && legal !== number && data.total_count > 0) data = await read(legal, false)
      number = legal
    }
  }
  if (data.members) {
    const members = new Set(data.members)
    for (const row of data.images) row.member = members.has(row.id)
  }
  return { data, number, totals }
}
