import { useMotionValue, useSpring, useTransform, type MotionValue } from 'motion/react'
import { useLayoutEffect, useRef, type PointerEvent, type RefObject } from 'react'

// Slots never move. Only the glyphs and the glass respond to the pointer.
const pitch = 54
const radius = 120
const spread = 16
const padding = 12
const spring = { stiffness: 470, damping: 31, mass: 0.55 }

function wave(count: number, pointer: number) {
  const weights = Array.from({ length: count }, (_, index) => {
    const distance = Math.abs(pointer - (index - (count - 1) / 2) * pitch)
    return distance < radius ? (1 + Math.cos(Math.PI * distance / radius)) / 2 : 0
  })
  const extra = weights.reduce((total, weight) => total + weight * spread, 0)
  let offset = -extra / 2
  const icons = weights.map(weight => {
    const x = offset + weight * spread / 2
    offset += weight * spread
    return { x, scale: 1 + weight * 0.6 }
  })
  return { icons, width: 1 + extra / (count * pitch + padding) }
}

export function useDockWave(count: number, enabled: boolean, stage: RefObject<HTMLDivElement | null>) {
  const track = useRef<HTMLDivElement>(null)
  const center = useRef<number | null>(null)
  const frame = useMotionValue(wave(count, Infinity))
  const scaleX = useSpring(useTransform(frame, value => value.width), spring)

  function reset() {
    if (center.current === null) return
    center.current = null
    frame.set(wave(count, Infinity))
  }

  useLayoutEffect(() => {
    const node = track.current
    if (!node || !stage.current) return
    const observer = new ResizeObserver(() => {
      reset()
      node.toggleAttribute('data-scroll', count * pitch > node.clientWidth)
    })
    observer.observe(node)
    observer.observe(stage.current)
    document.addEventListener('visibilitychange', reset)
    return () => {
      reset()
      observer.disconnect()
      document.removeEventListener('visibilitychange', reset)
    }
  }, [enabled, count, stage])

  function move(event: PointerEvent<HTMLDivElement>) {
    if (!enabled || event.pointerType !== 'mouse') return
    if (center.current === null) {
      const node = event.currentTarget
      // Transformed children can inflate scrollWidth during a quick re-entry.
      if (!matchMedia('(hover: hover) and (pointer: fine)').matches || node.hasAttribute('data-scroll')) return
      if (node.clientWidth + padding + Math.ceil(radius / pitch) * spread + 24 > stage.current!.clientWidth) return
      const bounds = node.getBoundingClientRect()
      center.current = bounds.left + bounds.width / 2
    }
    frame.set(wave(count, event.clientX - center.current))
  }

  return { frame, scaleX, events: { ref: track, onPointerMove: move, onPointerLeave: reset, onPointerCancel: reset } }
}

export function useDockIcon(frame: MotionValue<ReturnType<typeof wave>>, index: number) {
  const scale = useSpring(useTransform(frame, value => value.icons[index].scale), spring)
  const x = useSpring(useTransform(frame, value => value.icons[index].x), spring)
  return { scale, x, originY: 1 }
}
