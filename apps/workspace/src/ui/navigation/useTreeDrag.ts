import {
  useEffect,
  useLayoutEffect,
  useRef,
  type PointerEvent as ReactPointerEvent,
  type RefObject,
} from 'react'

export type TreeDrag = {
  canDrag: (id: string) => boolean
  canDrop: (source: string, target: string) => boolean
  onDrop: (source: string, target: string) => void
}

// Use the same mouse threshold and dwell as the gallery. Keep payloads inside this tree.
export function useTreeDrag(
  viewport: RefObject<HTMLDivElement | null>,
  drag: TreeDrag | undefined,
  toggle: (id: string) => void,
) {
  const stop = useRef<() => void>(undefined)
  const latest = useRef({ drag, toggle })
  useLayoutEffect(() => {
    latest.current = { drag, toggle }
  })
  useEffect(() => () => stop.current?.(), [])

  return (event: ReactPointerEvent, source: string) => {
    if (
      !drag ||
      event.button !== 0 ||
      !event.isPrimary ||
      event.pointerType !== 'mouse' ||
      !drag.canDrag(source)
    )
      return
    stop.current?.()
    const view = viewport.current!
    const origin = event.currentTarget.parentElement!
    const { pointerId, clientX: startX, clientY: startY } = event
    let active = false
    let target: HTMLElement | null = null
    let timer = 0
    let frame = 0
    let x = startX
    let y = startY
    let last = 0

    function hit() {
      const row = document.elementFromPoint(x, y)?.closest<HTMLElement>('[data-tree-id]')
      return row && view.contains(row) ? row : null
    }
    function update() {
      const next = hit()
      const id = next?.dataset.treeId
      const valid =
        id !== undefined &&
        !next?.querySelector('[role=treeitem][aria-disabled=true]') &&
        latest.current.drag?.canDrop(source, id)
      const state = valid ? 'valid' : 'invalid'
      if (target !== next || target?.dataset.drop !== state) {
        clearTimeout(timer)
        target?.removeAttribute('data-drop')
        target = next
        if (target && id !== undefined) {
          target.dataset.drop = state
          if (valid && target.querySelector('[role=treeitem][aria-expanded=false]')) {
            timer = window.setTimeout(() => {
              if (
                target === hit() &&
                target?.querySelector('[role=treeitem][aria-expanded=false]') &&
                latest.current.drag?.canDrop(source, id)
              )
                latest.current.toggle(id)
            }, 550)
          }
        }
      }
      return valid ? id : undefined
    }

    function scroll(time: number) {
      frame = 0
      const rect = view.getBoundingClientRect()
      const edge = Math.min(36, rect.height / 3)
      const distance = y < rect.top + edge ? y - rect.top - edge : Math.max(0, y - rect.bottom + edge)
      if (!distance || x < rect.left || x >= rect.right || y < rect.top || y >= rect.bottom) return
      const before = view.scrollTop
      const speed = Math.min(1, Math.abs(distance) / edge) * 0.54
      view.scrollTop += Math.sign(distance) * Math.max(1, speed * Math.min(time - last, 32))
      last = time
      if (view.scrollTop !== before) frame = requestAnimationFrame(scroll)
    }

    function move(e: PointerEvent) {
      if (e.pointerId !== pointerId) return
      x = e.clientX
      y = e.clientY
      if (!active) {
        if (Math.hypot(x - startX, y - startY) < 6) return
        active = true
        view.setPointerCapture(pointerId)
        origin.dataset.dragging = ''
        view.addEventListener('lostpointercapture', cancel)
        view.addEventListener('scroll', update)
      }
      const bounds = view.getBoundingClientRect()
      if (x < bounds.left || x >= bounds.right || y < bounds.top || y >= bounds.bottom) {
        cancel()
        return
      }
      update()
      if (!frame) {
        last = performance.now()
        frame = requestAnimationFrame(scroll)
      }
    }

    function cancel() {
      document.removeEventListener('pointermove', move)
      document.removeEventListener('pointerup', end)
      document.removeEventListener('pointercancel', cancel)
      document.removeEventListener('keydown', escape, true)
      window.removeEventListener('blur', cancel)
      view.removeEventListener('lostpointercapture', cancel)
      view.removeEventListener('scroll', update)
      if (active && view.hasPointerCapture(pointerId)) view.releasePointerCapture(pointerId)
      clearTimeout(timer)
      cancelAnimationFrame(frame)
      origin.removeAttribute('data-dragging')
      target?.removeAttribute('data-drop')
      stop.current = undefined
    }
    function end(e: PointerEvent) {
      if (e.pointerId !== pointerId) return
      x = e.clientX
      y = e.clientY
      const id = active ? update() : undefined
      cancel()
      if (id !== undefined) latest.current.drag?.onDrop(source, id)
    }
    function escape(e: KeyboardEvent) {
      if (e.key === 'Escape' && active) {
        e.preventDefault()
        cancel()
      }
    }
    stop.current = cancel
    document.addEventListener('pointermove', move)
    document.addEventListener('pointerup', end)
    document.addEventListener('pointercancel', cancel)
    document.addEventListener('keydown', escape, true)
    window.addEventListener('blur', cancel)
  }
}
