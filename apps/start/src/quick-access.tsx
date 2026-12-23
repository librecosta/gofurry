import { useEffect, useRef, useState } from 'react'
import { motion } from 'motion/react'
import { CaretLeftIcon } from '@phosphor-icons/react/dist/csr/CaretLeft'
import { CaretRightIcon } from '@phosphor-icons/react/dist/csr/CaretRight'
import { PlusIcon } from '@phosphor-icons/react/dist/csr/Plus'
import { useStartPreferences } from './preferences'
import { quickCell, quickLayout } from './quick-layout'
import type { WorkspaceBounds } from './desktop-layout'
import { useStartMotion } from './ui/motion'
import { cx } from './styles/classes'
import { useQuickAccess } from './quick-access-data'
import { siteLimit } from './quick-model'
import { useQuickMessages } from './quick-access-messages'
import { useStartSurface } from './ui/start-material'
import { useQuickDrag } from './quick-drag'
import { DragPreview, QuickTile } from './quick-tile'
import styles from './quick-access.module.scss'

export function QuickAccess({ bounds }: { bounds: WorkspaceBounds }) {
  const { data } = useQuickAccess()
  const { showAdd } = useStartPreferences()
  const add = data.sites.length < siteLimit && (!data.sites.length || showAdd)
  if (!data.desktopIds.length && !add) return null
  return <DesktopSites bounds={bounds} add={add} />
}

function DesktopSites({ bounds, add }: { bounds: WorkspaceBounds; add: boolean }) {
  const { data, openLauncher } = useQuickAccess()
  const prefs = useStartPreferences()
  const m = useQuickMessages()
  const transition = useStartMotion(0.2)
  const count = data.desktopIds.length + Number(add)
  const layout = quickLayout(bounds, prefs, count)
  const { capacity, cols, rows, tileWidth, tileHeight, gap, rowGap, vertical } = layout
  const [anchor, setAnchor] = useState(0)
  const pages = Math.ceil(count / capacity)
  const page = Math.min(pages - 1, Math.floor(anchor / capacity))
  const start = page * capacity
  const dotCount = Math.min(pages, layout.inlinePager ? 3 : Math.max(3, Math.min(7, Math.floor(layout.gridWidth / 16))))
  const firstDot = Math.max(0, Math.min(page - Math.floor(dotCount / 2), pages - dotCount))
  const glass = useStartSurface('quick-icon', add && page === pages - 1)
  const container = useRef<HTMLDivElement>(null)
  const touch = useRef<{ x: number; y: number } | null>(null)
  const [direction, setDirection] = useState(1)
  const lastWheel = useRef({ time: -Infinity, direction: 0 })
  useEffect(() => { if (anchor >= count) setAnchor(start) }, [anchor, count, start])

  function go(next: number) {
    if (next < 0 || next >= pages || next === page) return
    setDirection(Math.sign(next - page))
    if (container.current?.contains(document.activeElement)) container.current.focus({ preventScroll: true })
    setAnchor(next * capacity)
  }
  const drag = useQuickDrag({ scope: { kind: 'desktop' }, paging: { page, pages, layout, area: container, go } })
  const edge = drag.preview?.edge
  const Hint = edge === -1 ? CaretLeftIcon : CaretRightIcon
  useEffect(() => {
    if (pages < 2 || drag.preview) return
    const node = container.current!
    function wheel(event: WheelEvent) {
      if (event.ctrlKey || event.metaKey || event.altKey || event.defaultPrevented) return
      const delta = Math.abs(event.deltaX) > Math.abs(event.deltaY) ? event.deltaX : event.deltaY
      if (!delta) return
      const direction = Math.sign(delta), next = page + direction
      if (next < 0 || next >= pages) return
      event.preventDefault()
      const time = performance.now()
      const inertia = direction === lastWheel.current.direction && time - lastWheel.current.time < 150
      lastWheel.current = { time, direction }
      if (!inertia) go(next)
    }
    function swipe(event: TouchEvent) {
      if (!touch.current || !event.cancelable || event.touches.length !== 1) return
      const point = event.touches[0]
      // A native fling can swallow the next tap even after our page settles.
      if (Math.abs(point.clientX - touch.current.x) > Math.max(8, Math.abs(point.clientY - touch.current.y))) {
        event.preventDefault()
      }
    }
    node.addEventListener('wheel', wheel, { passive: false })
    node.addEventListener('touchmove', swipe, { passive: false })
    return () => {
      node.removeEventListener('wheel', wheel)
      node.removeEventListener('touchmove', swipe)
    }
  }, [page, pages, capacity, !!drag.preview])

  return <>
    <div ref={container} data-quick-access data-paged={pages > 1 || undefined} data-compact={layout.compact || undefined}
      data-inline-pager={layout.inlinePager || undefined} className={styles.area} role="group" aria-label={m.quick} tabIndex={-1}
      style={{ left: layout.x, top: layout.y, width: layout.gridWidth, height: layout.boxHeight,
        '--icon': prefs.quickSize + 'px', '--label': (prefs.quickSize === 36 ? 10 : prefs.quickSize === 56 ? 12 : 11) + 'px',
      } as React.CSSProperties}
      onKeyDown={event => {
        if (drag.preview || !event.currentTarget.contains(event.target as Node) || event.altKey || event.ctrlKey || event.metaKey || event.defaultPrevented || pages < 2) return
        const keys: Record<string, number> = { ArrowLeft: page - 1, ArrowRight: page + 1, PageUp: page - 1, PageDown: page + 1, Home: 0, End: pages - 1 }
        if (Object.prototype.hasOwnProperty.call(keys, event.key)) { event.preventDefault(); go(keys[event.key]) }
      }}
      // Capture before the site context menu consumes touchstart for long press.
      onTouchStartCapture={event => {
        const { touches } = event
        touch.current = pages > 1 && touches.length === 1 ? { x: touches[0].clientX, y: touches[0].clientY } : null
      }}
      onTouchCancelCapture={() => { touch.current = null }}
      onTouchEnd={event => {
        if (!touch.current) return
        const point = event.changedTouches[0], dx = point.clientX - touch.current.x
        if (Math.abs(dx) > Math.max(36, Math.abs(point.clientY - touch.current.y))) {
          if (event.cancelable) event.preventDefault()
          go(page - Math.sign(dx))
        }
        touch.current = null
      }}>
      <motion.div {...drag.props} key={start} className={styles.grid} data-quick-page={page + 1}
        initial={{ opacity: 0, x: direction * 10 }} animate={{ opacity: 1, x: 0 }} transition={transition}
        style={{ gridAutoFlow: vertical ? 'column' : 'row', columnGap: gap, rowGap,
          gridTemplateColumns: 'repeat(' + cols + ', ' + tileWidth + 'px)',
          gridTemplateRows: 'repeat(' + rows + ', ' + tileHeight + 'px)' }}>
        {drag.order.slice(start, start + capacity).map((id, i) =>
          <QuickTile key={id} id={id} cell={quickCell(layout, i)} scope={{ kind: 'desktop' }} index={start + i} drag={drag.preview} showName={prefs.showNames}
            onAction={(action, item, trigger) => openLauncher({
              source: 'desktop', trigger, folder: 'siteIds' in item ? item.id : undefined,
              rename: action === 'rename', edit: action === 'edit' ? item.id : undefined,
            })} />)}
        {add && page === pages - 1 && <button data-quick-manage style={quickCell(layout, count - 1 - start)} type="button" aria-label={m.add}
          className={styles.tile} onClick={event => openLauncher({ source: 'desktop', trigger: event.currentTarget, add: true })}>
          <span {...glass.props} className={cx(styles.icon, glass.className)}><PlusIcon size={30} weight="light" aria-hidden="true" /></span>
          {glass.binding}
        </button>}
      </motion.div>
      {pages > 1 && <div className={styles.dots}>
        {Array.from({ length: dotCount }, (_, i) => firstDot + i).map(i =>
          <button key={i} type="button" aria-label={m.page.replace('{n}', String(i + 1))}
            data-turn={!!edge && page + edge === i || undefined} aria-current={page === i ? 'page' : undefined} onClick={() => go(i)}>
            {!!edge && page + edge === i && <Hint data-quick-turn={edge} aria-hidden="true" size={15} weight="bold" />}
          </button>)}
      </div>}
    </div>
    <DragPreview drag={drag} />
  </>
}
