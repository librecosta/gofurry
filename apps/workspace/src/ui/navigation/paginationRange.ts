export type PageSlots = 5 | 7

export function currentPage(page: number, pageCount: number) {
  if (!Number.isSafeInteger(pageCount) || pageCount < 1) return 0
  return Number.isFinite(page) ? Math.min(pageCount, Math.max(1, Math.trunc(page))) : 1
}

// Each gap occupies one slot. Fill a one-page gap with the page itself.
export function pageNumbers(page: number, pageCount: number, slots: PageSlots = 7) {
  const current = currentPage(page, pageCount)
  if (!current) return []
  if (pageCount <= slots) return Array.from({ length: pageCount }, (_, i) => i + 1)
  const radius = (slots - 5) / 2
  const start = Math.min(Math.max(current - radius, 3), pageCount - 2 - radius * 2)
  const end = start + radius * 2
  const pages: (number | 'before' | 'after')[] = [1, start === 3 ? 2 : 'before']
  for (let n = start; n <= end; n++) pages.push(n)
  pages.push(end === pageCount - 2 ? pageCount - 1 : 'after', pageCount)
  return pages
}

export function pageRange(page: number, total: number, pageSize: number) {
  const count = Number.isSafeInteger(total) && total > 0 ? total : 0
  const pageCount = Number.isSafeInteger(pageSize) && pageSize > 0 ? Math.ceil(count / pageSize) : 0
  const current = currentPage(page, pageCount)
  const start = current ? (current - 1) * pageSize + 1 : 0
  return { pageCount, total: count, start, end: current ? Math.min(count, current * pageSize) : 0 }
}
