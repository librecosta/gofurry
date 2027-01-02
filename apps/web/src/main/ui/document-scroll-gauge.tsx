// Adapted from TuneShape's VerticalScrollGaugePreview and vertical-scroll-gauge.
// Copyright (c) 2026 TuneShape contributors. See TuneShape.LICENSE.txt.
import { useCallback, useLayoutEffect, useRef, useState, type KeyboardEvent, type PointerEvent, type RefObject } from 'react'
import { useLocation } from '@tanstack/react-router'
import { motion, useMotionValue, useReducedMotion, useSpring, useTransform } from 'motion/react'
import styles from './document-scroll-gauge.module.scss'

const spring = { stiffness: 300, damping: 36, mass: 0.6, restDelta: 0.001, skipInitialAnimation: true }
const scrollSteps: Readonly<Record<string, number | undefined>> = {
  ArrowUp: -0.025, ArrowDown: 0.025, ArrowRight: 0.025, ArrowLeft: -0.025, PageDown: 0.1, PageUp: -0.1,
}
type PointerCapture = { dragging: boolean; stop: () => void; dispose: () => void }

function clampProgress(value: number) {
  return Math.max(0, Math.min(value, 1))
}

function scrollTravel(viewport: Element) {
  return Math.max(0, viewport.scrollHeight - viewport.clientHeight)
}

function keyProgress(key: string, progress: number) {
  if (key === 'Home') return 0
  if (key === 'End') return 1
  const step = Object.prototype.hasOwnProperty.call(scrollSteps, key) ? scrollSteps[key] : undefined
  return step === undefined ? undefined : clampProgress(progress + step)
}

export function DocumentScrollGauge({ label, centered, target }: {
  label: string; centered?: boolean; target?: RefObject<HTMLElement | null>
}) {
  const location = useLocation({ select: value => value.href })
  const reduced = useReducedMotion()
  const track = useRef<HTMLSpanElement>(null)
  const capture = useRef<PointerCapture | null>(null)
  const seekTarget = useRef<number | null>(null)
  const progress = useMotionValue(0)
  const smooth = useSpring(0, spring)
  const [scrollable, setScrollable] = useState<boolean | null>(null)
  const [dragging, setDragging] = useState(false)
  const [percent, setPercent] = useState(0)
  const position = useTransform(reduced || dragging ? progress : smooth, value => `${clampProgress(value) * 100}%`)
  const getViewport = useCallback(() => target ? target.current : document.scrollingElement, [target])

  const measure = useCallback((initializing = false) => {
    const viewport = getViewport()
    if (!viewport) return

    const travel = scrollTravel(viewport)
    if (seekTarget.current !== null && Math.abs(Math.min(seekTarget.current, travel) - viewport.scrollTop) <= 1) {
      seekTarget.current = null
    }
    setScrollable(travel > 0)
    if (travel === 0) capture.current?.stop()
    const next = travel > 0 ? clampProgress(viewport.scrollTop / travel) : 0
    setPercent(Math.round(next * 100))
    if (initializing || reduced || capture.current?.dragging || travel === 0) {
      progress.set(next)
      smooth.jump(next)
    } else if (next !== progress.get()) {
      progress.set(next)
      smooth.set(next)
    }
  }, [getViewport, progress, reduced, smooth])

  const stopSeek = useCallback(() => {
    if (seekTarget.current === null) return
    seekTarget.current = null
    const viewport = getViewport()
    viewport?.scrollTo({ top: viewport.scrollTop, behavior: 'instant' })
  }, [getViewport])

  useLayoutEffect(() => {
    const sync = () => measure()
    const stopOnScrollKey = (event: globalThis.KeyboardEvent) => {
      if (event.key === ' ' || keyProgress(event.key, 0) !== undefined) stopSeek()
    }
    const viewport = target?.current
    const scroller = viewport ?? window
    const observer = new ResizeObserver(sync)
    observer.observe(viewport ?? document.documentElement)
    // ScrollArea's content wrapper grows as further batches arrive.
    const content = viewport ? viewport.firstElementChild : document.body
    if (content) observer.observe(content)
    scroller.addEventListener('scroll', sync, { passive: true })
    window.addEventListener('resize', sync, { passive: true })
    window.addEventListener('pageshow', sync)
    // Cancel a seek before the native wheel or touch gesture applies its first delta.
    window.addEventListener('wheel', stopSeek, { passive: true, capture: true })
    window.addEventListener('pointerdown', stopSeek, { passive: true, capture: true })
    window.addEventListener('keydown', stopOnScrollKey, true)
    measure(true)
    return () => {
      observer.disconnect()
      scroller.removeEventListener('scroll', sync)
      window.removeEventListener('resize', sync)
      window.removeEventListener('pageshow', sync)
      window.removeEventListener('wheel', stopSeek, true)
      window.removeEventListener('pointerdown', stopSeek, true)
      window.removeEventListener('keydown', stopOnScrollKey, true)
      capture.current?.dispose()
      stopSeek()
    }
  }, [measure, stopSeek, target])

  useLayoutEffect(() => {
    capture.current?.stop()
    setDragging(false)
    stopSeek()
    measure(true)
  }, [location, measure, stopSeek])

  function scrollToProgress(value: number, behavior: ScrollBehavior = 'instant') {
    const viewport = getViewport()
    if (!viewport) return
    const top = value * scrollTravel(viewport)
    seekTarget.current = behavior === 'smooth' && Math.abs(top - viewport.scrollTop) > 1 ? top : null
    viewport.scrollTo({ top, behavior })
    measure()
  }

  function startPointer(event: PointerEvent<HTMLDivElement>) {
    if (!event.isPrimary || event.button !== 0 || capture.current) return
    event.preventDefault()
    const slider = event.currentTarget
    const { pointerId: pointer, clientX: startX, clientY: startY } = event
    slider.focus({ preventScroll: true })
    slider.setPointerCapture(pointer)

    // The footer can move the track during a drag. Keep the original pointer mapping.
    const bounds = track.current?.getBoundingClientRect()
    const scrollAtPointer = (clientY: number, behavior: ScrollBehavior) => {
      if (bounds?.height) scrollToProgress(clampProgress((clientY - bounds.top) / bounds.height), behavior)
    }
    const moved = (input: globalThis.PointerEvent) => Math.hypot(input.clientX - startX, input.clientY - startY) > 6
    const controller = new AbortController()
    const dispose = () => {
      controller.abort()
      capture.current = null
      if (slider.hasPointerCapture(pointer)) slider.releasePointerCapture(pointer)
    }
    const stop = () => {
      dispose()
      if (session.dragging) {
        smooth.jump(progress.get())
        setDragging(false)
      }
    }
    const session = { dragging: false, dispose, stop }
    capture.current = session

    const scope = { signal: controller.signal }
    const end = (input: globalThis.PointerEvent) => { if (input.pointerId === pointer) stop() }
    window.addEventListener('pointermove', input => {
      if (input.pointerId !== pointer) return
      if (input.buttons === 0) {
        stop()
        return
      }
      if (!session.dragging) {
        if (!moved(input)) return
        stopSeek()
        session.dragging = true
        setDragging(true)
      }
      scrollAtPointer(input.clientY, 'instant')
    }, scope)
    window.addEventListener('pointerup', input => {
      if (input.pointerId !== pointer) return
      stop()
      if (!session.dragging && !moved(input)) scrollAtPointer(input.clientY, reduced ? 'instant' : 'smooth')
    }, scope)
    window.addEventListener('pointercancel', end, scope)
    window.addEventListener('blur', stop, scope)
    slider.addEventListener('lostpointercapture', end, scope)
  }

  function onGaugeKey(event: KeyboardEvent<HTMLDivElement>) {
    if (event.ctrlKey || event.metaKey || event.altKey) return
    const next = keyProgress(event.key, progress.get())
    if (next === undefined) return
    event.preventDefault()
    event.stopPropagation()
    stopSeek()
    scrollToProgress(next)
  }

  return <div className={styles.gauge} hidden={!scrollable} data-document-scroll-gauge={scrollable !== null ? '' : undefined}
    data-dragging={dragging} data-alongside={centered || undefined} data-viewport={target ? '' : undefined}
    role="slider" tabIndex={0} aria-label={label} aria-orientation="vertical"
    aria-valuemin={0} aria-valuemax={100} aria-valuenow={percent} aria-valuetext={`${percent}%`}
    onPointerDown={startPointer} onKeyDown={onGaugeKey}>
    <span ref={track} className={styles.track} aria-hidden="true">
      <motion.span className={styles.fill} style={{ height: position }} />
      <motion.span className={styles.percent} style={{ top: position }}>{percent}%</motion.span>
    </span>
  </div>
}
