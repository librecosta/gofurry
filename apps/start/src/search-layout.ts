import type { LayoutPreferences } from './preferences'

export function searchSpace(width: number, height: number, margin: number, sidebar: boolean) {
  const edge = width <= 640 || height <= 520 ? 12 : 24
  const rowWidth = width - margin * 2
  const railWidth = width - 2 * (edge + 64 + 10)
  const maxWidth = sidebar && railWidth >= 264 ? Math.min(rowWidth, railWidth) : rowWidth
  return { edge, railWidth, maxWidth }
}

export const dockClearance = 64 + 12

export function clockLayout(available: number, prefs: Pick<LayoutPreferences, 'searchWidth' | 'searchHeight' | 'clockFormat' | 'searchLayout'>, zh: boolean) {
  const { searchWidth, searchHeight, clockFormat, searchLayout } = prefs
  const grow = (searchHeight - 48) / 8
  const time = 88 + grow * 10 + (clockFormat === '12h' ? 32 : 0)
  const full = time + (zh ? 150 : 140) + grow * 8
  const compact = full - (zh ? 36 : 32)
  const room = available - searchWidth - 10
  const mode = searchLayout === 'search' ? 'off' : room >= full ? 'full' : room >= compact ? 'short' : 'time'
  const clock = mode === 'off' ? 0 : mode === 'full' ? full : mode === 'short' ? compact : time
  const stack = !!clock && available < 264 + clock + 10
  const extra = !clock || stack ? 0 : clock + 10
  const field = Math.min(searchWidth, available - extra)
  return { mode, clock, stack, field, width: field + extra }
}
