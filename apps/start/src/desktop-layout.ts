import type { LayoutPreferences } from './preferences'
import type { useWidgets } from './widget-state'
import { restingLength } from './dock-wave'

type Bar = Pick<ReturnType<typeof useWidgets>, 'layout' | 'widgets' | 'sidebarPosition' | 'floatingPosition'>
type Size = { width: number; height: number }
export type Rect = Size & { x: number; y: number }
export type Measurements = Size & {
  margin: number; safeBottom: number; preferredTop: number
  logo: Rect; actions: Size; platforms: Size
}

export function clockLayout(available: number, prefs: LayoutPreferences, zh: boolean) {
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

const end = (r: Rect) => r.y + r.height
const centerSpace = (r: Rect, width: number) => 2 * (Math.max(r.x, width - r.x - r.width) - width / 2 - 12)

// Only the resting widget dimensions and the natural size of the toolbar enter
// this calculation. A wave, temporary search or popup never moves the desktop.
export function desktopLayout(view: Measurements, prefs: LayoutPreferences, bar: Bar, zh: boolean) {
  const { width, height, logo, actions, margin, safeBottom, platforms } = view
  const { toolbarPosition, searchHeight, searchPosition, searchMode, searchLayout } = prefs
  const edge = width <= 640 || height <= 520 ? 12 : 24
  const base = Math.max(edge, safeBottom)
  const layout = bar.widgets.length ? bar.layout : 'hidden'
  const dock = layout === 'dock', ball = layout === 'floating'
  const rail = layout === 'sidebar' ? bar.sidebarPosition : null
  const length = restingLength(bar.widgets.length)
  const dockWidth = Math.min(width - 2 * Math.max(12, margin - 12), length)
  const bottom = toolbarPosition.startsWith('bottom')
  const left = toolbarPosition.endsWith('left')
  const inset = logo.x
  let side = inset, top = logo.y
  if (bottom) {
    top = height - Math.max(logo.y, safeBottom) - actions.height
    if (ball && bar.floatingPosition === toolbarPosition) {
      if (edge + 50 + 12 + actions.width + inset <= width) side = edge + 50 + 12
      else top = height - base - 50 - 10 - actions.height
    }
    if (dock && inset + actions.width + 12 > (width - dockWidth) / 2) {
      top = height - base - 64 - 10 - actions.height
    }
  } else if (logo.width && logo.width + actions.width + 12 + 2 * inset > width) {
    top += logo.height + 6
  } else if (left && logo.width) side += logo.width + 12

  const toolbar = { ...actions, x: left ? side : width - side - actions.width, y: top }
  const head = Math.max(logo.height ? end(logo) + 8 : 12, !bottom && actions.height ? end(toolbar) + 8 : 0)
  const floor = height - (dock ? base + 64 + 12 : Math.max(24, safeBottom))
  const obstacles: Rect[] = []
  if (logo.width) obstacles.push(logo)
  if (actions.width) obstacles.push(toolbar)
  if (ball) obstacles.push({
    x: bar.floatingPosition.endsWith('left') ? edge : width - edge - 50, y: height - base - 50, width: 50, height: 50,
  })
  const nearBottom = searchPosition === 'bottom'
  const always = searchMode === 'visible'
  const solo = searchMode === 'typing' && searchLayout === 'search-clock'
  const visible = always || solo
  const rowWidth = width - margin * 2
  const railWidth = width - 2 * (edge + 64 + 10)
  const besideRail = rail && railWidth >= 264
  const maxWidth = besideRail ? Math.min(rowWidth, railWidth) : rowWidth
  let available = maxWidth
  let y = nearBottom ? floor - searchHeight : Math.max(head, Math.min(view.preferredTop, floor - searchHeight))
  // A small corner button need not cost an entire row. Prefer a shorter
  // date and then a narrower field before lifting the row above the toolbar.
  const min = Math.min(maxWidth, 264 + (searchLayout === 'search-clock' ? 10 + clockLayout(0, prefs, zh).clock : 0))
  const idleClock = solo ? clockLayout(maxWidth, prefs, zh).clock : 0
  const list = always && platforms.height ? platforms.height + 4 : 0
  for (const obstacle of obstacles) {
    if (obstacle.y < head || obstacle.y >= y + searchHeight + (nearBottom ? 0 : list) + 10) continue
    if (!nearBottom && list && centerSpace(obstacle, width) < platforms.width) {
      y = Math.min(y, obstacle.y - 10 - searchHeight - list)
      continue
    }
    const room = centerSpace(obstacle, width)
    // When typing wakes search it can cover the corner controls temporarily.
    if (idleClock && room >= idleClock) continue
    if (room >= min) available = Math.min(available, room)
    else { y = obstacle.y - 10 - searchHeight; available = maxWidth }
  }
  const pair = clockLayout(available, prefs, zh)
  const stack = pair.stack ? searchHeight + 8 : 0
  if (always) {
    y = Math.max(head + stack + (nearBottom ? list : 0), y)
    if (!nearBottom) y = Math.max(head + stack, Math.min(y, floor - searchHeight - list))
  }

  const searchTop = always ? y - stack - (nearBottom ? list : 0) : y
  const footprint = visible ? searchHeight + (always ? list + stack : 0) : 0
  const occupied = always ? Math.max(pair.width, platforms.width) : solo ? pair.clock : 0
  let railTop = head
  let railBottom = bottom && left === (rail === 'left') && actions.width ? height - top + 10 : base
  if (rail && occupied > railWidth) {
    if (searchTop - head > height - railBottom - searchTop - footprint) railBottom = height - searchTop + 8
    else railTop = searchTop + footprint + 8
  }
  if (rail) {
    const availableHeight = height - railTop - railBottom
    const railHeight = Math.min(availableHeight, length)
    const railY = Math.max(railTop, Math.min((height - railHeight) / 2, height - railBottom - railHeight))
    const padding = Math.max(railTop, railBottom)
    if (height - 2 * padding >= length) railTop = railBottom = padding
    else {
      railTop = railY
      railBottom = height - railY - railHeight
    }
  }
  const quickFloor = height - (dock ? base + 64 + 8 : Math.max(12, safeBottom))
  return {
    width, height, margin, safeBottom, toolbar, rail, edge, head, railTop, railBottom, obstacles,
    formTop: y, preferredTop: view.preferredTop, quickFloor, maxWidth, pair, searchTop, searchHeight: footprint, searchLeft: (width - occupied) / 2,
  }
}

export type WorkspaceBounds = ReturnType<typeof desktopLayout>
