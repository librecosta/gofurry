import { useMotionValue, useSpring, useTransform, type MotionValue } from 'motion/react'
import { useLayoutEffect, useRef, type PointerEvent, type RefObject } from 'react'
import type { WidgetLayout } from './widget-state'

const diameter = 40
const gap = 16
const radius = 150
const spring = { mass: 0.1, stiffness: 150, damping: 12 }

// Solve against the enlarged centres rather than feeding the moving DOM back into
// the springs. A stationary pointer has a single target, even after a fast sweep.
function diameters(count: number, pointer: number, anchored = false) {
  const sizes = Array<number>(count).fill(diameter)
  if (!Number.isFinite(pointer)) return sizes
  for (let pass = 0; pass < 7; pass++) {
    let edge = -(sizes.reduce((sum, size) => sum + size, 0) + gap * (count - 1)) / (anchored ? 1 : 2)
    let change = 0
    for (let i = 0; i < count; i++) {
      const previous = sizes[i]
      const distance = Math.abs(pointer - (edge + previous / 2))
      sizes[i] = diameter * (2 - Math.min(distance / radius, 1))
      change = Math.max(change, Math.abs(previous - sizes[i]))
      edge += previous + gap
    }
    if (change < 0.01) break
  }
  return sizes
}

export function restingLength(count: number) {
  return count * (diameter + gap) - gap + 32
}

export function useDockWave(count: number, layout: WidgetLayout, enabled: boolean,
  stage: RefObject<HTMLDivElement | null>, openingDuration: number) {
  const vertical = layout !== 'dock'
  const anchored = layout === 'floating'
  const readyAt = useRef(0)
  const center = useRef<number | null>(null)
  const frame = useMotionValue(diameters(count, Infinity))

  function reset() {
    if (center.current === null) return
    center.current = null
    frame.set(diameters(count, Infinity))
  }

  useLayoutEffect(() => {
    const root = stage.current!
    const observer = new ResizeObserver(([{ contentRect }]) => {
      reset()
      const available = vertical ? contentRect.height : contentRect.width
      const length = restingLength(count) + (anchored ? 52 : 0)
      root.toggleAttribute('data-scroll', available < length)
      root.toggleAttribute('data-compact', available < length + Math.min(count * diameter, 92))
    })
    observer.observe(root)
    document.addEventListener('visibilitychange', reset)
    return () => {
      reset()
      observer.disconnect()
      document.removeEventListener('visibilitychange', reset)
    }
  }, [count, stage, vertical, anchored])

  // Ignore the path from the handle across the unfolding buttons. Only a new
  // pointer movement after opening can start a wave, never a timer or replay.
  useLayoutEffect(() => {
    readyAt.current = performance.now() + openingDuration
  }, [openingDuration])
  useLayoutEffect(() => { if (!enabled) reset() }, [enabled])

  function move(event: PointerEvent<HTMLDivElement>) {
    if (!enabled || event.pointerType !== 'mouse' || event.timeStamp < readyAt.current) return
    if (center.current === null) {
      if (stage.current?.hasAttribute('data-compact')) return
      if (!matchMedia('(hover: hover) and (pointer: fine)').matches) return
      const bounds = event.currentTarget.getBoundingClientRect()
      center.current = anchored ? bounds.bottom : vertical ? bounds.top + bounds.height / 2 : bounds.left + bounds.width / 2
    }
    const coordinate = vertical ? event.clientY : event.clientX
    frame.set(diameters(count, coordinate - center.current, anchored))
  }

  return { frame, events: { onPointerMove: move, onPointerLeave: reset, onPointerCancel: reset } }
}

export function useDockSize(frame: MotionValue<number[]>, index: number) {
  return useSpring(useTransform(frame, sizes => sizes[index]), spring)
}
