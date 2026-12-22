import { useLayoutEffect, useRef, useState, type PointerEvent as ReactPointerEvent, type TouchEvent as ReactTouchEvent } from 'react'
import { useMotionValue } from 'motion/react'
import { useQuickAccess } from './quick-access-data'
import { folderLimit, orderFor, reordered, siteLimit, type Order } from './quick-model'
import { canCreateShortcut } from './shortcut-id'

type Point = { clientX: number; clientY: number }
type Pages = { page: number; pages: number; capacity: number; go: (page: number) => void }
type Options = {
  scope: Order
  paging?: Pages
  edit?: () => void
  merge?: (source: string, target: string) => void
  leaveFolder?: () => void
}
type Preview = { id: string; index: number; merge?: string; out: boolean }

export function useQuickDrag(options: Options) {
  const { data, entries, commit } = useQuickAccess()
  const order = orderFor(data, options.scope)
  const grid = useRef<HTMLDivElement>(null)
  const cancel = useRef<(() => void) | null>(null)
  const latest = useRef(options)
  const [preview, setPreview] = useState<Preview>()
  const x = useMotionValue(0), y = useMotionValue(0)
  useLayoutEffect(() => { latest.current = options })
  const folder = options.scope.kind === 'folder' ? options.scope.id : undefined
  useLayoutEffect(() => () => cancel.current?.(), [data, folder, options.paging?.capacity])

  function begin(target: EventTarget, point: Point, touch: boolean) {
    if (!(target instanceof Element) || cancel.current || !grid.current?.contains(target)) return
    const tile = target.closest<HTMLElement>('[data-quick-tile]')
    const id = tile?.dataset.quickTile
    if (!tile || !id) return
    const source = entries.get(id)!
    const origin = order.indexOf(id)
    const { scope } = options
    const wasPage = options.paging?.page
    const startX = point.clientX, startY = point.clientY
    let active = false, held = false, finished = false
    let candidate: string | undefined, armed: string | undefined, edge = 0
    let holdTimer = 0, mergeTimer = 0, pageTimer = 0, scrolling = 0
    let dest = -1, out = false, last: Point = point, scrollStep = 0
    const controller = new AbortController()
    const listen = { capture: true, signal: controller.signal }
    const previousSelect = document.body.style.userSelect

    let drawn: Preview | undefined
    function draw(index: number) {
      if (drawn && drawn.index === index && drawn.merge === armed && drawn.out === out) return
      const next = { id: source.id, index, merge: armed, out }
      drawn = next
      setPreview(next)
    }
    function dwell(next?: string) {
      if (candidate === next) return
      window.clearTimeout(mergeTimer)
      candidate = next
      armed = undefined
      if (next) mergeTimer = window.setTimeout(() => {
        armed = next
        draw(drawn?.index ?? origin)
      }, 'siteIds' in entries.get(next)! ? 320 : 400)
    }
    function turn(direction: number) {
      if (edge === direction) return
      window.clearTimeout(pageTimer)
      edge = direction
      if (edge) pageTimer = window.setTimeout(() => {
        const paging = latest.current.paging!
        paging.go(paging.page + edge)
        dwell()
        draw(origin)
      }, 500)
    }
    function scroll(step: number) {
      scrollStep = step
      if (!step) { window.clearInterval(scrolling); scrolling = 0 }
      else if (!scrolling) scrolling = window.setInterval(() => {
        const node = grid.current
        if (!node) return
        const before = node.scrollTop
        node.scrollTop += scrollStep
        if (node.scrollTop === before) scroll(0)
        else hit(last)
      }, 24)
    }
    function hit(point: Point) {
      last = point
      const node = grid.current!
      const px = point.clientX, py = point.clientY
      const rect = node.getBoundingClientRect()
      const paging = latest.current.paging
      const inside = px >= rect.left && px < rect.right && py >= rect.top && py < rect.bottom
      out = scope.kind === 'folder' && !!document.elementFromPoint(px, py)?.closest('[data-quick-out]')
      dest = -1
      if (!inside) {
        turn(0); scroll(0); dwell(); draw(origin)
        return
      }
      if (paging) {
        const zone = Math.min(22, rect.width * .2)
        turn(px < rect.left + zone && paging.page ? -1 : px > rect.right - zone && paging.page + 1 < paging.pages ? 1 : 0)
      } else if (node.scrollHeight > node.clientHeight) {
        scroll(py < rect.top + 24 ? -7 : py > rect.bottom - 24 ? 7 : 0)
      }

      // Layout offsets ignore Motion transforms. The immutable source order maps
      // these slots to IDs even while the intervening tiles are moving aside.
      const localX = px - rect.left, localY = py - rect.top + node.scrollTop
      let nearest = Infinity, dx = 0, dy = 0, radius = 0
      const cells = node.querySelectorAll<HTMLElement>('[data-quick-id]')
      cells.forEach((cell, index) => {
        const icon = cell.querySelector<HTMLElement>('[data-quick-icon]')!
        const horizontal = localX - cell.offsetLeft - cell.offsetWidth / 2
        const vertical = localY - cell.offsetTop - icon.offsetTop - icon.offsetHeight / 2
        const distance = horizontal ** 2 + vertical ** 2
        if (distance < nearest) {
          nearest = distance
          dest = (paging ? paging.page * paging.capacity : 0) + index
          radius = icon.offsetWidth * .275
          dx = horizontal
          dy = vertical
        }
      })
      if (paging && !cells.length) dest = order.length - 1
      const item = entries.get(order[dest])
      const center = Math.abs(dx) <= radius && Math.abs(dy) <= radius
      const canMerge = scope.kind === 'root' && !('siteIds' in source) && item && item.id !== id &&
        ('siteIds' in item ? item.siteIds.length < siteLimit : data.folders.length < folderLimit && canCreateShortcut())
      dwell(center && canMerge ? item.id : undefined)
      // Leave the candidate in place on approach. Crossing its far edge
      // displaces it; a quick release on its center is still an ordinary sort.
      const step = Math.sign(dest - origin)
      const approach = canMerge && Math.abs(dy) < 26 && step * dx <= radius
      draw(dest < 0 ? origin : approach ? dest - step : dest)
    }
    function move(point: Point) {
      const distance = Math.hypot(point.clientX - startX, point.clientY - startY)
      if (!active) {
        if (distance < 7) return
        if (touch && !held) { finish(false); return }
        active = true
        document.body.style.userSelect = 'none'
      }
      x.set(point.clientX); y.set(point.clientY)
      hit(point)
    }
    function finish(drop: boolean, point?: Point) {
      if (finished) return
      finished = true
      controller.abort()
      cancel.current = null
      window.clearTimeout(holdTimer)
      if (drop && active && point) hit(point)
      window.clearTimeout(mergeTimer)
      window.clearTimeout(pageTimer)
      scroll(0)
      if (active) {
        document.body.style.userSelect = previousSelect
        setPreview(undefined)
        if (!touch) {
          const block = (event: MouseEvent) => { event.preventDefault(); event.stopImmediatePropagation() }
          document.addEventListener('click', block, { capture: true, once: true })
          window.setTimeout(() => document.removeEventListener('click', block, true), 0)
        }
      }
      if (!drop || !active || (!out && dest < 0)) {
        if (active && wasPage !== undefined) latest.current.paging?.go(wasPage)
        if (drop && held && !active) {
          if (scope.kind === 'desktop') tile!.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: startX, clientY: startY }))
          else options.edit?.()
        }
        return
      }
      if (out) {
        commit({ type: 'move', id: source.id })
        options.leaveFolder?.()
      } else if (armed) options.merge?.(source.id, armed)
      else commit({ type: 'sort', scope, id: source.id, index: dest })
    }

    const abort = () => finish(false)
    cancel.current = abort
    window.addEventListener('blur', abort, { signal: controller.signal })
    window.addEventListener('resize', abort, listen)
    document.addEventListener('visibilitychange', abort, listen)
    window.addEventListener('keydown', event => {
      if (event.key !== 'Escape') return
      event.preventDefault(); event.stopPropagation(); abort()
    }, listen)
    if (touch) {
      holdTimer = window.setTimeout(() => { held = true }, 390)
      window.addEventListener('touchstart', abort, listen)
      // Long press belongs to the tile until release; don't let the browser
      // open its own link menu mid-drag.
      window.addEventListener('contextmenu', event => {
        event.preventDefault()
        event.stopPropagation()
      }, listen)
      window.addEventListener('touchmove', event => {
        if (event.touches.length !== 1) { abort(); return }
        if (held && event.cancelable) event.preventDefault()
        move(event.touches[0])
      }, { ...listen, passive: false })
      window.addEventListener('touchend', event => {
        if (held) {
          if (event.cancelable) event.preventDefault()
          event.stopPropagation()
        }
        finish(true, event.changedTouches[0])
      }, { ...listen, passive: false })
      window.addEventListener('touchcancel', abort, listen)
    } else {
      window.addEventListener('pointermove', move, listen)
      window.addEventListener('pointerup', event => finish(true, event), listen)
      window.addEventListener('pointercancel', abort, listen)
    }
  }

  return {
    preview, x, y, order: preview ? reordered(order, preview.id, preview.index) : order,
    props: {
      ref: grid,
      onPointerDownCapture(event: ReactPointerEvent) {
        if (event.button === 0 && event.isPrimary && event.pointerType !== 'touch') begin(event.target, event, false)
      },
      onTouchStartCapture(event: ReactTouchEvent) {
        if (event.touches.length !== 1 || !(event.target as Element).closest('[data-quick-tile]')) return
        event.stopPropagation()
        begin(event.target, event.touches[0], true)
      },
    },
  }
}
