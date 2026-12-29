import { useLayoutEffect, useMemo, useRef, useState, type RefObject } from 'react'
import { arrange, visibleRows, rowContaining, type Layout } from './layout'

type Image = { id: string; width: number; height: number }
type Anchor = RefObject<{ id: string; top: number } | null>

// Rows belong to a single result set. Neither scrolling nor selection reflows it.
type Options = {
  viewport?: RefObject<HTMLElement | null>
  anchor?: Anchor
  appendedAt?: number
  caption?: number
  paged?: boolean
}
export function useRows(
  images: readonly Image[],
  width: number,
  target: number,
  gap: number,
  { viewport, anchor, appendedAt, caption = 0, paged }: Options,
) {
  const host = useRef<HTMLDivElement>(null)
  const previous = useRef<{ layout: Layout; last: Image }>(undefined)
  const [pitch, measure] = useState(54)
  const list = target === 0
  const layout = useMemo<Layout>(() => {
    if (list)
      return {
        width,
        target,
        gap: 2,
        count: images.length,
        height: Math.max(0, images.length * pitch - 2),
        rows: images.map((_, start) => ({ start, top: start * pitch, height: pitch - 2, widths: [width] })),
      }
    const old = previous.current
    const prefix =
      !caption && old && appendedAt === old.layout.count && images[appendedAt - 1] === old.last
        ? old.layout
        : undefined
    const grid = arrange(images, Math.max(1, width), target, gap, prefix)
    if (caption) {
      grid.rows.forEach((row, n) => {
        row.top += n * caption
      })
      grid.height += caption * grid.rows.length
    }
    return grid
  }, [width, target, gap, images, appendedAt, pitch, list, caption])
  const [windowRows, setWindow] = useState({ start: 0, end: 0 })
  useLayoutEffect(() => {
    previous.current = images.length ? { layout, last: images[images.length - 1] } : undefined
    const node = host.current,
      area = viewport?.current
    if (!node || (viewport && !area)) return
    const region = area ?? window
    const relativeTop = () => node.getBoundingClientRect().top - (area?.getBoundingClientRect().top ?? 0)
    const saved = anchor?.current
    if (anchor) anchor.current = null
    if (saved && area) {
      const row = rowContaining(
        layout.rows,
        images.findIndex(x => x.id === saved.id),
      )
      if (row) {
        const sticky = area.querySelector('[data-tools]')?.getBoundingClientRect().bottom ?? 0
        area.scrollTop +=
          node.getBoundingClientRect().top + row.top - Math.max(saved.top, sticky - row.height + 20)
      }
    }
    // Explicit pagination already caps the DOM at one page (96 images) and
    // a viewer crossing pages can immediately focus the last tile on return.
    if (paged) return
    let frame = 0
    function update() {
      frame = 0
      const range = visibleRows(layout, -relativeTop(), area?.clientHeight ?? window.innerHeight)
      setWindow(old => (old.start === range.start && old.end === range.end ? old : range))
    }
    function queue() {
      if (!frame) frame = requestAnimationFrame(update)
    }
    update()
    const observer = new ResizeObserver(queue)
    observer.observe(area ?? document.documentElement)
    if (node.parentElement) observer.observe(node.parentElement)
    region.addEventListener('scroll', queue, { passive: true })
    return () => {
      region.removeEventListener('scroll', queue)
      observer.disconnect()
      cancelAnimationFrame(frame)
    }
  }, [layout, images, viewport, anchor, paged])
  useLayoutEffect(() => {
    if (!list) return
    const item = host.current?.querySelector('li')
    if (!item) return
    const observer = new ResizeObserver(() => measure(item.getBoundingClientRect().height + 2))
    observer.observe(item)
    return () => observer.disconnect()
  }, [layout, list, windowRows.start, windowRows.end])
  // A layout change may shrink the row count before the next measurement.
  const first = paged ? 0 : Math.min(windowRows.start, Math.max(0, layout.rows.length - 1))
  const limit = paged ? layout.rows.length : Math.min(layout.rows.length, windowRows.end)
  const start = layout.rows[first]?.start ?? 0
  const end = layout.rows[limit]?.start ?? images.length
  const top = layout.rows[first]?.top ?? 0
  const last = layout.rows[limit - 1]
  const style = {
    paddingBlockStart: top,
    paddingBlockEnd: last ? layout.height - last.top - last.height - caption : layout.height,
  }
  return { host, style, start, end, rows: layout.rows.slice(first, limit) }
}
