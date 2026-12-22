import type { LayoutPreferences } from './preferences'
import type { useWidgets } from './widget-state'

export type WorkspaceBounds = {
  width: number; height: number; margin: number; head: number; safeBottom: number
  searchTop: number; searchHeight: number; searchLeft: number
}

type Bar = Pick<ReturnType<typeof useWidgets>, 'layout' | 'widgets' | 'sidebarPosition' | 'floatingPosition'>

// Only resting footprints participate. Portals, suggestions and hover animations
// never enter the measurements or change the current page.
export function quickLayout(bounds: WorkspaceBounds, prefs: LayoutPreferences, bar: Bar, count: number) {
  const { width, height, margin, head, safeBottom, searchLeft, searchHeight, searchTop } = bounds
  const { quickPosition: position, quickLines, quickSize: size, showNames } = prefs
  const edge = width <= 640 || height <= 520 ? 12 : 24
  const layout = bar.widgets.length ? bar.layout : 'hidden'
  const side = position.endsWith('left') ? 'left' : position.endsWith('right') ? 'right' : null
  const vertical = position.startsWith('middle')
  const corner = side && !vertical
  const follow = position === 'follow'
  const top = position.startsWith('top')
  const bottom = position.startsWith('bottom')
  const baseWidth = size + (showNames ? 12 : 8)
  const baseHeight = size + 8 + (showNames ? size === 56 ? 24 : 22 : 0)
  const gap = (width < 768 ? 10 : 12) + (size - 44) / 4
  const rowGap = 6
  const clearance = Math.max(margin, edge) + 64 + 8
  const rail = layout === 'sidebar' ? bar.sidebarPosition : null
  const inset = rail && (!side || side === rail) ? clearance : margin
  const ball = layout === 'floating' && (!side || bar.floatingPosition.endsWith(side))
  const base = Math.max(edge, safeBottom)
  const floor = height - (layout === 'dock' ? base + 72 : ball ? base + 58 : Math.max(12, safeBottom))
  const start = searchTop + searchHeight + (searchHeight ? 8 : 0)
  const end = searchTop - 8
  const oneLine = baseHeight + (count > 1 ? 20 : 0)
  let left = rail === 'left' ? clearance : margin
  let right = width - (rail === 'right' ? clearance : margin)
  if (!side) { left = inset; right = width - inset }
  let low = head, high = floor
  const beside = side && searchHeight && searchLeft - inset - 8 >= baseWidth
  if (beside) {
    if (side === 'left') right = searchLeft - 8
    else left = width - searchLeft + 8
  } else if (searchHeight) {
    // Use the band above the field for top anchors, below for follow and
    // conflicting center anchors. On short screens take the larger free band.
    const above = end - head, below = floor - start
    if ((top && above >= oneLine) || (below < oneLine && above > below)) high = end
    else low = start
  } else if (follow && floor - start >= oneLine) low = start

  // A short landscape window can leave just one strip between the header,
  // search and dock. Keep names beside the icon there, without saving a new size.
  const compact = high - low < oneLine
  const inlinePager = high - low < 60 && count > 1
  const dots = inlinePager ? 0 : compact ? 16 : 20
  const pageSpace = inlinePager ? 56 : 0
  const tileWidth = compact && showNames ? Math.min(104, right - left - pageSpace) : baseWidth
  const tileHeight = compact ? 44 : baseHeight
  const maxColumns = vertical ? quickLines : corner ? 4 : width >= 1600 ? 10 : width >= 1200 ? 8 : width >= 768 ? 6 : 4
  const columns = Math.max(1, Math.min(maxColumns, count, Math.floor((right - left - pageSpace + gap) / (tileWidth + gap))))
  const rowLimit = vertical ? count : quickLines
  const fitRows = (space: number) => Math.max(1, Math.min(rowLimit, Math.floor((space + rowGap) / (tileHeight + rowGap))))
  const paged = count > columns * fitRows(high - low)
  const rows = Math.min(fitRows(high - low - (paged ? dots : 0)), vertical ? count : Math.ceil(count / columns))
  const cols = vertical ? Math.min(columns, Math.ceil(count / rows)) : columns
  const gridWidth = cols * (tileWidth + gap) - gap + (paged ? pageSpace : 0)
  const gridHeight = rows * (tileHeight + rowGap) - rowGap
  const boxHeight = Math.min(high - low, gridHeight + (paged ? dots : 0))
  const x = side === 'left' ? left : side === 'right' ? right - gridWidth : (width - gridWidth) / 2
  const desired = follow ? start : top ? low : bottom ? high - boxHeight : (height - boxHeight) / 2
  const y = Math.max(low, Math.min(desired, high - boxHeight))
  return {
    x, y, compact, inlinePager, cols, rows, gap, rowGap, tileWidth, tileHeight, vertical, gridWidth, boxHeight,
    capacity: cols * rows,
  }
}
