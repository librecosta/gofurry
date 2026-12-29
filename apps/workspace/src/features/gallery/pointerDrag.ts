import { edgeSpeed } from './dragGeometry'

type Session = {
  begin: () => void
  hit: (x: number, y: number, under: Element | null) => void
  draw: (x: number, y: number) => void
  finish: (commit: boolean) => void
}

// Capture on a stable host only after crossing the click threshold. A sidebar
// transition can replace its rail, and a responsive grid may reflow mid-drag.
export function trackPointer(down: PointerEvent, source: HTMLElement, session: Session) {
  const { pointerId, clientX: startX, clientY: startY } = down
  const lifetime = new AbortController()
  const { signal } = lifetime
  let x = startX,
    y = startY,
    active = false,
    frame = 0,
    previous = 0,
    remainder = 0
  let last: HTMLElement | null = null
  function schedule() {
    if (active && !frame) frame = requestAnimationFrame(tick)
  }
  function tick(time: number) {
    frame = 0
    if (!source.isConnected) return cancel()
    const under = document.elementFromPoint(x, y)
    const view =
      under?.closest<HTMLElement>('[data-sidebar-scroll],main > [data-axis] > [role=region]') ?? null
    if (last !== view) {
      last = view
      remainder = 0
      previous = 0
    }
    let by = 0
    const top = view?.scrollTop ?? 0
    if (view && view.scrollHeight > view.clientHeight) {
      const box = view.getBoundingClientRect()
      const speed = edgeSpeed(y - box.top, box.height)
      if ((speed < 0 && top > 0) || (speed > 0 && top + view.clientHeight < view.scrollHeight - 0.5)) {
        const delta = previous ? Math.min(40, time - previous) : 0
        previous = time
        remainder += (delta * speed) / 1000
        by = Math.trunc(remainder)
        remainder -= by
        schedule()
      } else {
        previous = 0
        remainder = 0
      }
    }
    session.hit(x, y, under)
    session.draw(x, y)
    if (view && by) view.scrollTop = top + by
  }
  function move(event: PointerEvent) {
    if (event.pointerId !== pointerId) return
    x = event.clientX
    y = event.clientY
    if (!active) {
      if (Math.hypot(x - startX, y - startY) < 5 || !source.isConnected) return
      if (!document.body.hasPointerCapture(pointerId)) document.body.setPointerCapture(pointerId)
      active = true
      session.begin()
      document.addEventListener('scroll', schedule, { capture: true, signal })
      window.addEventListener('resize', schedule, { signal })
      document.addEventListener('transitionend', schedule, { signal })
      document.body.addEventListener('lostpointercapture', lost, { signal })
    }
    schedule()
  }
  function lost(e: PointerEvent) {
    if (e.pointerId === pointerId && e.target === document.body) cancel()
  }
  function finish(commit = false) {
    if (signal.aborted) return
    lifetime.abort()
    cancelAnimationFrame(frame)
    if (active) {
      active = false
      // Let pointerup/cancel release capture implicitly. Releasing it early
      // on Escape would send the eventual click to the link under the mouse.
    }
    session.finish(commit)
  }
  function cancel() {
    finish(false)
  }
  document.addEventListener('pointermove', move, { signal })
  document.addEventListener(
    'pointerup',
    e => {
      if (e.pointerId !== pointerId) return
      if (!active || !source.isConnected) return cancel()
      session.hit(e.clientX, e.clientY, document.elementFromPoint(e.clientX, e.clientY))
      finish(true)
    },
    { signal },
  )
  document.addEventListener(
    'pointercancel',
    e => {
      if (e.pointerId === pointerId) cancel()
    },
    { signal },
  )
  document.addEventListener(
    'keydown',
    e => {
      if (active && e.key === 'Escape') {
        e.preventDefault()
        e.stopPropagation()
        cancel()
      }
    },
    { capture: true, signal },
  )
  window.addEventListener('blur', cancel, { signal })
  window.addEventListener('pagehide', cancel, { signal })
  window.addEventListener('popstate', cancel, { signal })
  return { cancel, schedule }
}
