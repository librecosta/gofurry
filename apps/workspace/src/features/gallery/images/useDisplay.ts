import { useId, useLayoutEffect, useRef, useState, type RefObject } from 'react'
import { read, save } from '../../../i18n/preferences'
import { inspectorWidths } from '../../../ui/components/Inspector'
import type { ThumbSize } from '../../../ui/components/ThumbnailSize'
import { useMobile } from '../../../app/shell/useMobile'

const key = 'gofurry.workspace.gallery.'
type View = 'grid' | 'list'
export function useDisplay() {
  const [view, setView] = useState<View>(() => (read(key + 'view') === 'list' ? 'list' : 'grid'))
  const [size, setSize] = useState<ThumbSize>(() => {
    const v = read(key + 'thumbnailSize')
    return v === 'small' || v === 'large' ? v : 'medium'
  })
  const id = useId()
  const main = useRef<HTMLElement>(null)
  const trigger = useRef<HTMLButtonElement>(null)
  const [available, measure] = useState(0)
  const [preferred, setWidth] = useState<number>(inspectorWidths.initial)
  const [pinned, pin] = useState(false)
  const [drawer, sheet] = useState(false)
  const mobile = useMobile()
  useLayoutEffect(() => {
    const observer = new ResizeObserver(([entry]) => measure(entry.contentRect.width))
    observer.observe(main.current!)
    return () => observer.disconnect()
  }, [])
  const max = Math.min(Math.floor(available) - 560, inspectorWidths.max)
  const canDock = !mobile && max >= inspectorWidths.min
  useLayoutEffect(() => {
    if (canDock && drawer) {
      pin(true)
      sheet(false)
    }
  }, [canDock, drawer])
  const docked = canDock && pinned
  return {
    view,
    size,
    id,
    main,
    trigger,
    preferred,
    max,
    setWidth,
    docked,
    drawer: !canDock && drawer,
    open: docked || drawer,
    toggle: (open: boolean) => (canDock ? pin(open) : sheet(open)),
    change: (next: View) => {
      setView(next)
      save(key + 'view', next)
    },
    resize: (next: ThumbSize) => {
      setSize(next)
      save(key + 'thumbnailSize', next)
    },
  }
}
export type Display = ReturnType<typeof useDisplay>

// Capture a visible resource once per discrete relayout. No scroll listener.
export function useAnchor(
  viewport: RefObject<HTMLDivElement | null>,
  tools: RefObject<HTMLDivElement | null>,
) {
  const saved = useRef<{ id: string; top: number } | null>(null)
  function capture() {
    const area = viewport.current
    if (!area || !area.scrollTop || !tools.current) return
    const top = tools.current.getBoundingClientRect().bottom
    const rows = area.querySelectorAll<HTMLElement>('[data-photo]')
    let lo = 0,
      hi = rows.length
    while (lo < hi) {
      const mid = (lo + hi) >> 1
      if (rows[mid].getBoundingClientRect().bottom < top + 8) lo = mid + 1
      else hi = mid
    }
    const row = rows[lo]
    if (!row) return
    const rect = row.getBoundingClientRect()
    if (rect.top < area.getBoundingClientRect().bottom)
      saved.current = { id: row.dataset.photo!, top: rect.top }
  }
  useLayoutEffect(() => {
    const anchor = saved.current,
      area = viewport.current
    saved.current = null
    if (!area || !anchor || !tools.current) return
    const row = area.querySelector<HTMLElement>('[data-photo="' + CSS.escape(anchor.id) + '"]')
    if (!row) return
    const box = row.getBoundingClientRect()
    const target = Math.max(anchor.top, tools.current.getBoundingClientRect().bottom - box.height + 20)
    area.scrollTop += box.top - target
  })
  return capture
}
