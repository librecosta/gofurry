import { useLayoutEffect, useRef, type RefObject } from 'react'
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

export function ThumbnailScroll({ rail, locale, id, step, count }: {
  rail: RefObject<HTMLUListElement | null>; locale: Locale; id: string; count: number; step: (delta: number) => void
}) {
  const grab = useRef(0)
  const track = useRef<HTMLDivElement>(null)

  function sync() {
    const el = rail.current!
    const bar = track.current!
    const range = el.scrollWidth - el.clientWidth
    const position = Math.max(0, Math.min(range, el.scrollLeft))
    // translateX percentages are relative to the thumb, not the whole track.
    bar.style.setProperty('--offset', 100 * position / (el.clientWidth || 1) + '%')
    bar.setAttribute('aria-valuenow', String(range > 0 ? Math.round(100 * position / range) : 0))
  }

  useLayoutEffect(() => {
    const el = rail.current!
    const bar = track.current!
    const controller = new AbortController()
    const options = { signal: controller.signal }
    const travel = () => el.scrollWidth - el.clientWidth
    function measure() {
      bar.setAttribute('aria-disabled', String(travel() <= 0))
      bar.tabIndex = travel() > 0 ? 0 : -1
      bar.style.setProperty('--size', 100 * el.clientWidth / (el.scrollWidth || 1) + '%')
      revealItem(el, el.querySelector('[aria-current]'))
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
      }
      el.scrollLeft = origin.left + delta
      sync()
    }, options)
    const finish = () => { origin = undefined }
    window.addEventListener('pointerup', finish, options)
    window.addEventListener('pointercancel', finish, options)
    el.addEventListener('click', event => {
      if (moved && event.detail) { event.preventDefault(); event.stopPropagation() }
    }, { ...options, capture: true })
    return () => { observer.disconnect(); controller.abort() }
  }, [rail, count])

  function seek(x: number) {
    const el = rail.current!
    const box = track.current!.getBoundingClientRect()
    const left = (x - box.left - grab.current) / box.width * el.scrollWidth
    el.scrollLeft = Math.max(0, Math.min(el.scrollWidth - el.clientWidth, left))
    sync()
  }

  return <div className={styles.scrollControls}>
    <button type="button" disabled={count === 1} aria-label={locale === 'zh' ? '上一项媒体' : 'Previous media'} onClick={() => step(-1)}>
      <CaretLeftIcon weight="bold" />
    </button>
    <div ref={track} className={styles.scrollTrack} role="scrollbar"
      aria-controls={id} aria-orientation="horizontal" aria-valuemin={0} aria-valuemax={100}
      aria-valuenow={0} aria-label={locale === 'zh' ? '滚动媒体缩略图' : 'Scroll media thumbnails'}
      onKeyDown={event => {
        const el = rail.current!
        if (el.scrollWidth <= el.clientWidth) return
        const positions: Record<string, number> = {
          Home: 0, End: el.scrollWidth, ArrowLeft: el.scrollLeft - 48, ArrowRight: el.scrollLeft + 48,
          PageUp: el.scrollLeft - el.clientWidth, PageDown: el.scrollLeft + el.clientWidth,
        }
        if (!Object.hasOwn(positions, event.key)) return
        event.preventDefault()
        el.scrollLeft = positions[event.key]
      }}
      onPointerDown={event => {
        if (event.button || !event.isPrimary || event.currentTarget.getAttribute('aria-disabled') === 'true') return
        const bar = event.currentTarget.firstElementChild!.getBoundingClientRect()
        grab.current = event.target === event.currentTarget ? bar.width / 2 : event.clientX - bar.left
        event.currentTarget.setPointerCapture(event.pointerId)
        if (event.target === event.currentTarget) seek(event.clientX)
      }}
      onPointerMove={event => { if (event.currentTarget.hasPointerCapture(event.pointerId)) seek(event.clientX) }}
    >
      <div />
    </div>
    <button type="button" disabled={count === 1} aria-label={locale === 'zh' ? '下一项媒体' : 'Next media'} onClick={() => step(1)}>
      <CaretRightIcon weight="bold" />
    </button>
  </div>
}
