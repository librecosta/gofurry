import { useCallback, useEffect, useId, useRef, useState, type KeyboardEvent, type ReactNode, type TouchEvent } from 'react'
import { animate, motion, useInView, useMotionValue, type AnimationPlaybackControls } from 'motion/react'
import type { Locale } from '../../locale-path'
import { cx } from '../../styles/classes'
import type { LiquidDirection } from './banner-liquid'
import { createBannerTransition } from './banner-transition'
import { Banner, type BannerProps } from './linked-media'
import styles from './banner-carousel.module.scss'

const copy = {
  en: {
    featured: 'Featured recommendations', carousel: 'carousel', slide: 'slide', pages: 'Choose a banner',
    show: (n: number) => 'Show banner ' + n,
  },
  zh: {
    featured: '精选推荐', carousel: '轮播', slide: '幻灯片', pages: '选择推荐',
    show: (n: number) => '显示第 ' + n + ' 个推荐',
  },
}

export function BannerCarousel({ items, locale, className }: {
  items: readonly BannerProps[]
  locale: Locale
  className?: string
}) {
  return <LiquidCarousel locale={locale} className={className} slides={items.map((item, index) => ({
    key: item.href + index, label: item.alt,
    render: active => <Banner {...item} active={active} fit="cover" />,
  }))} />
}

export function LiquidCarousel({ slides, locale, className, duration = 5, label, overlay, allowCanvasFallback = false }: {
  slides: readonly { key: string; label: string; render: (active: boolean, moving: boolean) => ReactNode }[]
  locale: Locale
  className?: string
  duration?: number
  label?: string
  overlay?: (index: number, moving: boolean) => ReactNode
  allowCanvasFallback?: boolean
}) {
  const id = useId()
  const root = useRef<HTMLElement>(null)
  const viewport = useRef<HTMLDivElement>(null)
  const effectHost = useRef<HTMLDivElement>(null)
  const transition = useRef<ReturnType<typeof createBannerTransition>>(null)
  const countdown = useRef<AnimationPlaybackControls>(null)
  const cancelArtworkWait = useRef<() => void>(null)
  const current = useRef(0)
  const [selected, setSelected] = useState(0)
  const [moving, setMoving] = useState(false)
  const [preparing, setPreparing] = useState(false)
  const [hovered, setHovered] = useState(false)
  const [focused, setFocused] = useState(false)
  const [visible, setVisible] = useState(false)
  const [reduced, setReduced] = useState(false)
  const [touching, setTouching] = useState(false)
  const touch = useRef<{ x: number; y: number } | null>(null)
  const swipedAt = useRef(0)
  const pagination = useRef<HTMLDivElement>(null)
  const progress = useMotionValue(0)
  const inView = useInView(root, { amount: 0.45 })
  const count = slides.length
  const index = selected < count ? selected : 0
  const rotates = count > 1 && visible && inView && !preparing && !moving && !reduced && !hovered && !focused && !touching
  const text = copy[locale]

  const select = useCallback((target: number, direction?: LiquidDirection) => {
    if (count < 2) return
    const previous = current.current % count
    const next = (target + count) % count
    cancelArtworkWait.current?.()
    cancelArtworkWait.current = null
    if (next === previous) { setPreparing(false); return }

    countdown.current?.stop()
    progress.jump(0)
    function commit() {
      cancelArtworkWait.current = null
      setPreparing(false)
      const host = effectHost.current
      const slides = viewport.current?.children
      if (!window.matchMedia('(prefers-reduced-motion: reduce)').matches && host) {
        const from = slides?.[previous]?.querySelector('img') ?? undefined
        const to = slides?.[next]?.querySelector('img') ?? undefined
        transition.current ??= createBannerTransition(host, setMoving, allowCanvasFallback)
        transition.current.start(from, to, direction ?? (next > previous ? 1 : -1))
      }
      current.current = next
      setSelected(next)
    }

    const slide = viewport.current?.children[next]
    const incoming = slide?.querySelector('img')
    if (allowCanvasFallback && slide && incoming && !incoming.naturalWidth) {
      setPreparing(true)
      cancelArtworkWait.current = waitForArtwork(slide, commit)
    } else commit()
  }, [allowCanvasFallback, count, progress])

  useEffect(() => {
    const preference = window.matchMedia('(prefers-reduced-motion: reduce)')
    const updateMotion = () => {
      setReduced(preference.matches)
      if (preference.matches) transition.current?.finish()
    }
    const updateVisibility = () => setVisible(!document.hidden)
    updateMotion()
    updateVisibility()
    preference.addEventListener('change', updateMotion)
    document.addEventListener('visibilitychange', updateVisibility)
    return () => {
      preference.removeEventListener('change', updateMotion)
      document.removeEventListener('visibilitychange', updateVisibility)
      cancelArtworkWait.current?.()
      cancelArtworkWait.current = null
      transition.current?.dispose()
      transition.current = null
    }
  }, [])

  useEffect(() => {
    if (!rotates) return
    const timer = animate(progress, 1, {
      duration: duration * (1 - progress.get()),
      ease: 'linear',
      onComplete: () => {
        if (!document.hidden) select(current.current + 1, 1)
      },
    })
    countdown.current = timer
    return () => {
      timer.stop()
      if (countdown.current === timer) countdown.current = null
    }
  }, [duration, index, progress, rotates, select])

  if (!count) return null

  function keyDown(event: KeyboardEvent<HTMLElement>) {
    if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return
    event.preventDefault()
    setFocused(true)
    const offset = event.key === 'ArrowLeft' ? -1 : 1
    const next = (current.current + offset + count) % count
    pagination.current?.querySelectorAll('button')[next]?.focus({ preventScroll: true })
    select(next, offset)
  }

  function touchStart(event: TouchEvent<HTMLElement>) {
    const start = event.touches.length === 1 ? event.touches[0] : undefined
    touch.current = start ? { x: start.clientX, y: start.clientY } : null
    swipedAt.current = 0
    setTouching(true)
  }

  function touchEnd(event: TouchEvent<HTMLElement>) {
    const start = touch.current
    const end = event.changedTouches[0]
    touch.current = null
    setTouching(false)
    if (!start || !end) return
    const dx = end.clientX - start.x
    if (Math.abs(dx) < 44 || Math.abs(dx) <= Math.abs(end.clientY - start.y)) return
    swipedAt.current = Date.now()
    const direction = dx < 0 ? 1 : -1
    select(current.current + direction, direction)
  }

  return <section ref={root} className={cx(styles.carousel, className)} aria-label={label ?? text.featured} aria-roledescription={text.carousel}
    onPointerEnter={event => { if (event.pointerType === 'mouse') setHovered(true) }}
    onPointerLeave={event => { if (event.pointerType === 'mouse') setHovered(false) }}
    onFocus={event => setFocused(event.target.matches(':focus-visible'))}
    onBlur={event => { if (!event.currentTarget.contains(event.relatedTarget)) setFocused(false) }}
    onKeyDown={count > 1 ? keyDown : undefined}>
    <div ref={viewport} id={id} className={styles.viewport}
      onTouchStart={count > 1 ? touchStart : undefined} onTouchEnd={count > 1 ? touchEnd : undefined}
      onTouchCancel={() => { touch.current = null; setTouching(false) }}
      onClickCapture={event => {
        if (Date.now() - swipedAt.current >= 400 || event.detail === 0) return
        swipedAt.current = 0
        event.preventDefault()
        event.stopPropagation()
      }}>
      {slides.map((item, target) => <div key={item.key} className={styles.slide} role="group"
        aria-roledescription={text.slide} aria-label={target + 1 + ' / ' + count} hidden={index !== target}>
        {item.render(index === target, moving)}
      </div>)}
      {overlay?.(index, moving)}
    </div>
    {count > 1 && <div ref={effectHost} className={styles.effect} hidden aria-hidden="true" />}
    {count > 1 && <>
      <span className={styles.announcement} aria-live={focused || reduced ? 'polite' : 'off'}>{slides[index].label} ({index + 1}/{count})</span>
      <div className={styles.pagination} role="group" aria-label={text.pages} ref={pagination}>
        {slides.map((item, target) => <button type="button" key={item.key} aria-label={text.show(target + 1)}
          aria-controls={id} aria-current={index === target ? 'true' : undefined} onClick={() => select(target)}>
          <span className={styles.track} aria-hidden="true">
            {index === target && <motion.span className={styles.fill} style={{ scaleX: reduced ? 1 : progress }} />}
          </span>
        </button>)}
      </div>
    </>}
  </section>
}

function waitForArtwork(slide: Element, ready: () => void) {
  const observer = new MutationObserver(check)
  const timeout = window.setTimeout(finish, 3000)
  slide.addEventListener('load', check, true)
  observer.observe(slide, { childList: true, subtree: true })

  function cancel() {
    window.clearTimeout(timeout)
    observer.disconnect()
    slide.removeEventListener('load', check, true)
  }

  function finish() {
    cancel()
    ready()
  }

  function check() {
    const image = slide.querySelector('img')
    if (!image || image.complete && image.naturalWidth) finish()
  }

  return cancel
}
