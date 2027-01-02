import { useLayoutEffect, useRef, useState, type PointerEvent } from 'react'

type Point = { x: number; y: number }
const origin = { x: 0, y: 0 }
const clamp = (n: number, min: number, max: number) => Math.min(max, Math.max(min, n))
const center = (a: Point, b: Point) => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 })
const distance = (a: Point, b: Point) => Math.max(1, Math.hypot(b.x - a.x, b.y - a.y))

export function useZoom(
  id: string,
  width: number,
  height: number,
  swipe: (forward: boolean) => void,
  close: () => void,
  reading = false,
) {
  const ref = useRef<HTMLDivElement>(null)
  const [area, setArea] = useState(origin)
  const [scale, setScale] = useState<number>()
  const [offset, pan] = useState(origin)
  const pointers = useRef(new Map<number, Point>())
  const start = useRef<Point | undefined>(undefined)
  const background = useRef(false)
  const fit = Math.min(1, area.x / width, area.y / height) || 1
  const zoom = scale === undefined ? fit : Math.max(fit * 0.5, scale)
  const min = fit * 0.5
  const max = Math.max(4, fit * 8, reading ? Math.min(16, area.x / width) : 0)
  function limit(at: Point, value: number) {
    const x = Math.max(0, (width * value - area.x) / 2),
      y = Math.max(0, (height * value - area.y) / 2)
    return { x: clamp(at.x, -x, x), y: clamp(at.y, -y, y) }
  }
  const pos = limit(offset, zoom)
  const movable = width * zoom > area.x + 0.01 || height * zoom > area.y + 0.01
  function adjust(value: number, at: Point = origin, to: Point = at) {
    const next = clamp(value, min, max)
    const ratio = next / zoom
    setScale(next)
    pan(limit({ x: to.x - (at.x - pos.x) * ratio, y: to.y - (at.y - pos.y) * ratio }, next))
  }
  function reset(actual = false) {
    setScale(actual ? 1 : undefined)
    pan(origin)
  }
  const point = (e: { clientX: number; clientY: number }) => {
    const box = ref.current!.getBoundingClientRect()
    return { x: e.clientX - box.left - box.width / 2, y: e.clientY - box.top - box.height / 2 }
  }
  useLayoutEffect(() => {
    reset()
    pointers.current.clear()
    start.current = undefined
  }, [id])
  function fitWidth() {
    const value = Math.min(max, area.x / width)
    setScale(value)
    pan(limit({ x: 0, y: height * value / 2 }, value))
  }
  useLayoutEffect(() => {
    if (!reading || !area.x || !area.y || !width || !height) return
    if (height > width * 2 && height > area.y) {
      const value = Math.min(1, area.x / width)
      setScale(value)
      pan(limit({ x: 0, y: height * value / 2 }, value))
    } else reset()
  }, [id, reading, area, width, height])
  useLayoutEffect(() => {
    const node = ref.current!
    // Fit before the first paint. ResizeObserver alone leaves one frame at natural size.
    function measure({ width: x, height: y }: DOMRectReadOnly) {
      setArea(previous => previous.x === x && previous.y === y ? previous : { x, y })
    }
    measure(node.getBoundingClientRect())
    const observer = new ResizeObserver(([entry]) => measure(entry.contentRect))
    observer.observe(node)
    // This surface owns pinch and swipe. Suppress the browser's follow-up fling
    // here so the next tap still activates a viewer control.
    function claimGesture(e: TouchEvent) {
      if (e.cancelable) e.preventDefault()
    }
    node.addEventListener('touchmove', claimGesture, { passive: false })
    return () => {
      observer.disconnect()
      node.removeEventListener('touchmove', claimGesture)
    }
  }, [])
  useLayoutEffect(() => {
    const node = ref.current!
    function wheel(e: WheelEvent) {
      e.preventDefault()
      adjust(zoom * Math.exp(clamp(-e.deltaY * 0.002, -0.4, 0.4)), point(e))
    }
    node.addEventListener('wheel', wheel, { passive: false })
    return () => node.removeEventListener('wheel', wheel)
  })
  const events = {
    onPointerDown(e: PointerEvent<HTMLDivElement>) {
      if (e.button !== 0 || (e.target as Element).closest('button')) return
      const here = point(e)
      const touches = pointers.current
      e.currentTarget.setPointerCapture(e.pointerId)
      touches.set(e.pointerId, here)
      background.current = touches.size === 1 && e.target === e.currentTarget
      start.current = touches.size === 1 && (!movable || background.current) ? here : undefined
    },
    onPointerMove(e: PointerEvent<HTMLDivElement>) {
      const touches = pointers.current,
        old = touches.get(e.pointerId)
      if (!old) return
      const here = point(e)
      touches.set(e.pointerId, here)
      if (start.current && distance(here, start.current) >= 4) background.current = false
      if (touches.size === 2) {
        const other = [...touches.entries()].find(([key]) => key !== e.pointerId)![1]
        adjust((zoom * distance(other, here)) / distance(other, old), center(old, other), center(here, other))
      } else if (movable && touches.size === 1) adjust(zoom, old, here)
    },
    onLostPointerCapture(e: PointerEvent) {
      pointers.current.delete(e.pointerId)
    },
    onPointerCancel(e: PointerEvent) {
      pointers.current.delete(e.pointerId)
      start.current = undefined
    },
    onPointerUp(e: PointerEvent<HTMLDivElement>) {
      if (!pointers.current.delete(e.pointerId) || !start.current) return
      const end = point(e),
        dx = end.x - start.current.x,
        dy = end.y - start.current.y
      start.current = undefined
      if (!movable && e.pointerType === 'touch' && Math.abs(dx) > 48 && Math.abs(dx) > Math.abs(dy) * 1.5) swipe(dx < 0)
      else if (background.current && Math.hypot(dx, dy) < 4) close()
    },
  }
  return {
    ref,
    events,
    zoom,
    adjust,
    reset,
    movable,
    fitWidth,
    min,
    max,
    style: {
      width: width * zoom,
      height: height * zoom,
      transform: 'translate(' + pos.x + 'px,' + pos.y + 'px)',
    },
  }
}
