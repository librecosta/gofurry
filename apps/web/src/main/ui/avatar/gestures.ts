import { useEffect, useRef, type RefObject } from 'react'
import { fill, transform, type Crop, type Point } from './crop'

function gesture(points: Map<number, Point>) {
  const [a, b] = points.values()
  if (!b) return { focus: a, distance: 1 }
  return {
    focus: { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 },
    distance: Math.max(.025, Math.hypot(a.x - b.x, a.y - b.y)),
  }
}

export function useCropGestures(view: RefObject<HTMLCanvasElement | null>, source: ImageBitmap,
  disabled: boolean, paint: (crop: Crop) => void) {
  const latest = useRef<Crop>(fill)
  const frame = useRef(0)

  function move(next: Crop) {
    latest.current = next
    if (!frame.current) frame.current = requestAnimationFrame(() => {
      frame.current = 0
      paint(latest.current)
    })
  }

  useEffect(() => {
    const canvas = view.current!
    if (disabled) return
    const points = new Map<number, Point>()
    function point(e: MouseEvent) {
      const box = canvas.getBoundingClientRect()
      return { x: (e.clientX - box.left) / box.width, y: (e.clientY - box.top) / box.height }
    }
    function down(e: PointerEvent) {
      if (e.button !== 0 || points.size === 2) return
      canvas.setPointerCapture(e.pointerId)
      points.set(e.pointerId, point(e))
    }
    function drag(e: PointerEvent) {
      if (!points.has(e.pointerId)) return
      const before = gesture(points)
      points.set(e.pointerId, point(e))
      const after = gesture(points)
      move(transform(source, latest.current, latest.current.zoom * after.distance / before.distance,
        before.focus, after.focus))
    }
    function up(e: PointerEvent) { points.delete(e.pointerId) }
    function wheel(e: WheelEvent) {
      e.preventDefault()
      const delta = e.deltaY * (e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? canvas.clientWidth : 1)
      move(transform(source, latest.current, latest.current.zoom * Math.exp(-delta * .002), point(e)))
    }
    function key(e: KeyboardEvent) {
      const step = e.shiftKey ? .1 : .02
      const c = latest.current
      switch (e.key) {
        case 'ArrowLeft': move(transform(source, { ...c, x: c.x - step }, c.zoom)); break
        case 'ArrowRight': move(transform(source, { ...c, x: c.x + step }, c.zoom)); break
        case 'ArrowUp': move(transform(source, { ...c, y: c.y - step }, c.zoom)); break
        case 'ArrowDown': move(transform(source, { ...c, y: c.y + step }, c.zoom)); break
        case '+': case '=': move(transform(source, c, c.zoom * 1.1)); break
        case '-': move(transform(source, c, c.zoom / 1.1)); break
        default: return
      }
      e.preventDefault()
    }
    canvas.addEventListener('pointerdown', down)
    canvas.addEventListener('pointermove', drag)
    canvas.addEventListener('pointerup', up)
    canvas.addEventListener('lostpointercapture', up)
    canvas.addEventListener('pointercancel', up)
    canvas.addEventListener('wheel', wheel, { passive: false })
    canvas.addEventListener('keydown', key)
    return () => {
      canvas.removeEventListener('pointerdown', down)
      canvas.removeEventListener('pointermove', drag)
      canvas.removeEventListener('pointerup', up)
      canvas.removeEventListener('lostpointercapture', up)
      canvas.removeEventListener('pointercancel', up)
      canvas.removeEventListener('wheel', wheel)
      canvas.removeEventListener('keydown', key)
    }
  }, [view, source, disabled])

  useEffect(() => () => cancelAnimationFrame(frame.current), [])
  return { latest, move }
}
