export type Destination = { page?: number; cursor?: string; push?: boolean; step?: 1 | -1 }
export function requestedPage() {
  const raw = new URLSearchParams(location.search).get('page') ?? ''
  const n = Number(raw)
  return /^\d+$/.test(raw) && n > 0 && n <= 2147483647 ? n : 1
}
export const temporaryOrder = () =>
  new URLSearchParams(location.search).get('sort') === 'size_desc' ? ('size_desc' as const) : undefined
export function writePage(page: number, push: boolean) {
  const url = new URL(location.href)
  if (page > 1) url.searchParams.set('page', String(page))
  else url.searchParams.delete('page')
  if (url.href !== location.href) history[push ? 'pushState' : 'replaceState'](history.state, '', url)
}
export function initialPage(
  paged: boolean,
  size: number,
  requested: number,
  resume: { offset: number; size: number; sort: string } | undefined,
  sort: string,
) {
  if (!paged || (resume && resume.sort !== sort)) return 1
  return resume && resume.size !== size ? Math.floor(resume.offset / size) + 1 : requested
}
export function firstVisible(area: HTMLElement | null) {
  if (!area || !area.scrollTop) return 0
  const rows = area.querySelectorAll<HTMLElement>('[data-photo]')
  const top = Math.max(
    area.getBoundingClientRect().top,
    area.querySelector('[data-tools]')?.getBoundingClientRect().bottom ?? 0,
  )
  let low = 0,
    high = rows.length
  while (low < high) {
    const mid = (low + high) >> 1
    if (rows[mid].getBoundingClientRect().bottom <= top) low = mid + 1
    else high = mid
  }
  return Math.min(low, Math.max(0, rows.length - 1))
}
