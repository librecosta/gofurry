import { motion, useMotionValue, useReducedMotion, useSpring, useTransform } from 'motion/react'
import { useEffect, useRef, useState, type RefObject } from 'react'
import { CaretLeftIcon } from '@phosphor-icons/react/dist/ssr/CaretLeft'
import { CaretRightIcon } from '@phosphor-icons/react/dist/ssr/CaretRight'
import type { Locale } from '../locale-path'
import styles from './profile.module.scss'

// Only move the horizontal strip. scrollIntoView can also move the document.
export function revealItem(rail: HTMLElement, target: Element | null, behavior: ScrollBehavior = 'instant') {
  if (!target) return
  const bounds = rail.getBoundingClientRect()
  const item = target.getBoundingClientRect()
  const left = item.left < bounds.left ? item.left - bounds.left : Math.max(0, item.right - bounds.right)
  if (left) rail.scrollBy({ left, behavior })
}

export function ThumbnailScroll({ rail, locale, id }: {
  rail: RefObject<HTMLUListElement | null>; locale: Locale; id: string
}) {
  const [width, setWidth] = useState(1)
  const offset = useMotionValue(0)
  const smooth = useSpring(offset, { stiffness: 650, damping: 48, mass: .5 })
  const reduce = useReducedMotion()
  const [dragging, setDragging] = useState(false)
  const x = useTransform(reduce || dragging ? offset : smooth, value => value + '%')
  const grab = useRef(0)
  const track = useRef<HTMLDivElement>(null)

  useEffect(() => {
    const el = rail.current!
    const controller = new AbortController()
    const options = { signal: controller.signal }
    const travel = () => el.scrollWidth - el.clientWidth
    function sync() {
      const range = travel()
      // Percent translation is relative to the thumb, even when the buttons narrow the track.
      const position = Math.max(0, Math.min(range, el.scrollLeft))
      offset.set(100 * position / (el.clientWidth || 1))
      track.current?.setAttribute('aria-valuenow', String(range > 0 ? Math.round(100 * position / range) : 0))
    }
    function measure() {
      revealItem(el, el.querySelector('[aria-current]'))
      setWidth(el.clientWidth / (el.scrollWidth || 1))
      sync()
    }
    measure()
    const observer = new ResizeObserver(measure)
    observer.observe(el)
    el.addEventListener('scroll', sync, options)
    el.addEventListener('wheel', event => {
      if (event.ctrlKey || event.shiftKey || Math.abs(event.deltaX) >= Math.abs(event.deltaY)) return
      const delta = event.deltaY * (event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? el.clientWidth : 1)
      if (!travel() || (delta < 0 ? el.scrollLeft <= 0 : el.scrollLeft >= travel() - 1)) return
      event.preventDefault()
      el.scrollLeft += delta
    }, { ...options, passive: false })

    // Touch uses native inertia and axis locking. Capture mouse drags only after leaving the click threshold.
    let origin: { id: number; x: number; left: number } | undefined
    let moved = false
    el.addEventListener('pointerdown', event => {
      moved = false
      if (event.pointerType === 'touch' || event.button || !travel()) return
      origin = { id: event.pointerId, x: event.clientX, left: el.scrollLeft }
    }, options)
    el.addEventListener('pointermove', event => {
      if (!origin || origin.id !== event.pointerId || !(event.buttons & 1)) return
      const delta = origin.x - event.clientX
      if (!moved && Math.abs(delta) < 5) return
      if (!moved) {
        el.setPointerCapture(event.pointerId)
        moved = true
        setDragging(true)
      }
      el.scrollLeft = origin.left + delta
    }, options)
    const finish = () => {
      if (origin) { origin = undefined; setDragging(false) }
    }
    window.addEventListener('pointerup', finish, options)
    window.addEventListener('pointercancel', finish, options)
    el.addEventListener('click', event => {
      if (moved && event.detail) { event.preventDefault(); event.stopPropagation() }
    }, { ...options, capture: true })
    return () => { observer.disconnect(); controller.abort() }
  }, [rail, offset])

  if (width >= 1) return null
  function seek(x: number) {
    const el = rail.current!
    const box = track.current!.getBoundingClientRect()
    el.scrollLeft = (x - box.left - grab.current) / box.width * el.scrollWidth
  }
  function move(direction: number) {
    const el = rail.current!
    el.scrollBy({ left: direction * el.clientWidth * .8, behavior: reduce ? 'instant' : 'smooth' })
  }

  return <div className={styles.scrollControls}>
    <button type="button" aria-label={locale === 'zh' ? '向左滚动缩略图' : 'Scroll thumbnails left'} onClick={() => move(-1)}>
      <CaretLeftIcon weight="bold" />
    </button>
    <div ref={track} className={styles.scrollTrack} role="scrollbar" tabIndex={0}
      aria-controls={id} aria-orientation="horizontal" aria-valuemin={0} aria-valuemax={100}
      aria-valuenow={0} aria-label={locale === 'zh' ? '滚动媒体缩略图' : 'Scroll media thumbnails'}
      onKeyDown={event => {
        const el = rail.current!
        const positions: Record<string, number> = {
          Home: 0, End: el.scrollWidth, ArrowLeft: el.scrollLeft - 48, ArrowRight: el.scrollLeft + 48,
          PageUp: el.scrollLeft - el.clientWidth, PageDown: el.scrollLeft + el.clientWidth,
        }
        if (!Object.hasOwn(positions, event.key)) return
        event.preventDefault()
        el.scrollLeft = positions[event.key]
      }}
      onPointerDown={event => {
        if (event.button) return
        const bar = event.currentTarget.firstElementChild!.getBoundingClientRect()
        grab.current = event.target === event.currentTarget ? bar.width / 2 : event.clientX - bar.left
        event.currentTarget.setPointerCapture(event.pointerId)
        setDragging(true)
        seek(event.clientX)
      }}
      onPointerMove={event => { if (event.currentTarget.hasPointerCapture(event.pointerId)) seek(event.clientX) }}
      onLostPointerCapture={() => setDragging(false)}>
      <motion.div style={{ width: width * 100 + '%', x }} />
    </div>
    <button type="button" aria-label={locale === 'zh' ? '向右滚动缩略图' : 'Scroll thumbnails right'} onClick={() => move(1)}>
      <CaretRightIcon weight="bold" />
    </button>
  </div>
}
