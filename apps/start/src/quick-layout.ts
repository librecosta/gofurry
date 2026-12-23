import type { LayoutPreferences } from './preferences'
import type { WorkspaceBounds } from './desktop-layout'

export function quickLayout(bounds: WorkspaceBounds, prefs: LayoutPreferences, count: number) {
  const { width, height, margin, searchLeft, searchHeight, searchTop, rail, edge, obstacles } = bounds
  const { quickPosition: position, quickLines, quickSize: size, showNames } = prefs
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
  const inset = Math.max(margin, edge + 64 + 8)
  let left = rail && (rail === 'left' || !side) ? inset : margin
  let right = width - (rail && (rail === 'right' || !side) ? inset : margin)
  const minWidth = baseWidth + 8
  const beside = !!side && !!searchHeight && searchLeft - (side === 'left' ? left : width - right) >= minWidth
  if (beside) {
    if (side === 'left') right = searchLeft - 8
    else left = width - searchLeft + 8
  }

  // Reserve a corner only when a row at this anchor could actually reach it.
  const maxColumns = vertical ? quickLines : corner ? 4 : width >= 1600 ? 10 : width >= 1200 ? 8 : width >= 768 ? 6 : 4
  const compactWidth = 104
  const span = Math.min(right - left, Math.min(maxColumns, count) * (compactWidth + gap) - gap + 56)
  const x0 = side === 'left' ? left : side === 'right' ? right - span : (width - span) / 2
  let low = !side || side === rail ? Math.max(margin, bounds.head) : margin
  let high = bounds.quickFloor
  for (const r of obstacles) {
    if (r.x + r.width + 8 <= x0 || r.x >= x0 + span + 8) continue
    if (r.y < height / 2) low = Math.max(low, r.y + r.height + 8)
    else high = Math.min(high, r.y - 8)
  }
  const ceiling = low, floor = high
  const start = searchTop + searchHeight + (searchHeight ? 8 : 0)
  const end = searchTop - 8
  const oneLine = baseHeight + (count > 1 ? 20 : 0)
  const up = prefs.searchPosition === 'bottom'
  if (!beside && searchHeight) {
    const above = end - low, below = high - start
    if ((up || top) && above >= oneLine || below < oneLine && above > below) high = end
    else low = start
  } else if (follow && !searchHeight) {
    if (up) high = Math.min(high, searchTop + prefs.searchHeight)
    else if (high - start >= oneLine) low = start
  }

  // A short landscape window can leave just one strip between the header,
  // search and dock. Keep names beside the icon there, without saving a new size.
  if (high - low < 44) {
    // Recover the clearances before compromising the 44px compact target.
    low = Math.max(ceiling - 8, low - 8)
    high = Math.min(floor + 8, high + 8)
  }
  const compact = high - low < oneLine
  const inlinePager = high - low < 60 && count > 1 && right - left >= 106
  const dots = inlinePager ? 0 : compact ? 16 : 20
  const pageSpace = inlinePager ? 56 : 0
  const tileWidth = compact && showNames ? Math.min(compactWidth, right - left - pageSpace) : baseWidth
  const tileHeight = compact ? 44 : baseHeight
  const columns = Math.max(1, Math.min(maxColumns, count, Math.floor((right - left - pageSpace + gap) / (tileWidth + gap))))
  const rowLimit = vertical ? count : quickLines
  const fitRows = (space: number) => Math.max(1, Math.min(rowLimit, Math.floor((space + rowGap) / (tileHeight + rowGap))))
  const paged = count > columns * fitRows(high - low)
  const fromRight = side === 'right'
  const rows = Math.min(fitRows(high - low - (paged ? dots : 0)), vertical || fromRight ? count : Math.ceil(count / columns))
  const cols = vertical || fromRight ? Math.min(columns, Math.ceil(count / rows)) : columns
  const gridWidth = cols * (tileWidth + gap) - gap + (paged ? pageSpace : 0)
  const gridHeight = rows * (tileHeight + rowGap) - rowGap
  const boxHeight = Math.min(high - low, gridHeight + (paged ? dots : 0))
  const x = side === 'left' ? left : side === 'right' ? right - gridWidth : (width - gridWidth) / 2
  const desired = follow ? (up ? high - boxHeight : start) : top ? low : bottom ? high - boxHeight : (height - boxHeight) / 2
  const y = Math.max(low, Math.min(desired, high - boxHeight))
  return {
    x, y, compact, inlinePager, fromRight, cols, rows, gap, rowGap, tileWidth, tileHeight, vertical, gridWidth, boxHeight,
    capacity: cols * rows,
  }
}

type Grid = Pick<ReturnType<typeof quickLayout>, 'cols' | 'rows' | 'vertical' | 'fromRight'>

// Mirror cells only, keeping DOM order, text, pager and launcher unchanged.
export function quickCell(grid: Grid, index: number) {
  if (!grid.fromRight) return undefined
  return { gridColumn: grid.cols - Math.floor(index / grid.rows), gridRow: index % grid.rows + 1 }
}

export function quickSlot(grid: Grid, col: number, row: number) {
  if (grid.fromRight) return (grid.cols - 1 - col) * grid.rows + row
  return grid.vertical ? col * grid.rows + row : row * grid.cols + col
}
