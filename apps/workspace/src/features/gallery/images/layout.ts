// Rows use display dimensions. Very long panoramas get a bounded slot with contain.
type Dimensions = { width: number; height: number }
export type Row = { start: number; top: number; height: number; widths: number[] }
export type Layout = {
  rows: Row[]
  height: number
  count: number
  width: number
  target: number
  gap: number
}

export function arrange(
  images: readonly Dimensions[],
  width: number,
  target: number,
  gap: number,
  prefix?: Layout,
): Layout {
  const floor = Math.max(0.4, 44 / Math.max(44, target))
  // Only a cursor append may supply a prefix. Its open tail can still reflow.
  const rows =
    prefix && prefix.width === width && prefix.target === target && prefix.gap === gap
      ? prefix.rows.slice(0, -1)
      : []
  const tail = rows.at(-1)
  let start = tail ? tail.start + tail.widths.length : 0
  let top = tail ? tail.top + tail.height + gap : 0
  const ratio = (i: number) => Math.min(4, Math.max(floor, images[i].width / images[i].height))
  let sum = 0,
    narrow = Infinity
  function flush(end: number, last: boolean) {
    const room = width - (end - start - 1) * gap
    const height = Math.min(room / sum, last ? target : target * 1.4)
    const widths: number[] = []
    let x = 0
    for (let i = start; i < end; i++) {
      const aspect = ratio(i)
      const across = Math.round(x + aspect * height) - Math.round(x)
      widths.push(across)
      x += aspect * height
    }
    rows.push({ start, top, widths, height: Math.round(height) })
    top += Math.round(height) + gap
    start = end
    sum = 0
    narrow = Infinity
  }
  for (let i = start; i < images.length; i++) {
    const aspect = ratio(i)
    const next = sum + aspect
    const room = width - (i - start) * gap
    // Break before an outlier would squeeze a neighbour below its touch target.
    if (
      i > start &&
      ((room / next) * Math.min(narrow, aspect) < 44 ||
        (room / next < target * 0.78 && (room + gap) / sum <= target * 1.4))
    )
      flush(i, false)
    narrow = Math.min(narrow, aspect)
    sum += aspect
    if (sum * target >= width - (i - start) * gap) flush(i + 1, false)
  }
  if (start < images.length) flush(images.length, true)
  return { width, target, gap, count: images.length, rows, height: Math.max(0, top - gap) }
}

// First row whose bottom lies beyond the requested offset.
export function rowAt(rows: readonly Row[], offset: number) {
  let lo = 0,
    hi = rows.length
  while (lo < hi) {
    const mid = (lo + hi) >>> 1
    if (rows[mid].top + rows[mid].height <= offset) lo = mid + 1
    else hi = mid
  }
  return lo
}

export function rowContaining(rows: readonly Row[], index: number) {
  let lo = 0,
    hi = rows.length
  while (lo < hi) {
    const mid = (lo + hi) >>> 1
    if (rows[mid].start <= index) lo = mid + 1
    else hi = mid
  }
  return rows[lo - 1]
}

export function visibleRows(layout: Layout, offset: number, viewport: number) {
  const padding = viewport * 0.75
  const start = Math.min(Math.max(0, layout.rows.length - 1), rowAt(layout.rows, offset - padding))
  const end = Math.min(
    layout.rows.length,
    Math.max(start + 1, rowAt(layout.rows, offset + viewport + padding) + 1),
  )
  return { start, end }
}

export function justify(images: readonly Dimensions[], width: number, target: number, gap: number) {
  return arrange(images, width, target, gap).rows.flatMap(row =>
    row.widths.map(width => ({ width, height: row.height })),
  )
}
