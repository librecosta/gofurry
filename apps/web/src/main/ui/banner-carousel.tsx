import { useEffect, useRef, useState, type KeyboardEvent, type TouchEvent } from 'react'
import { CaretLeftIcon } from '@phosphor-icons/react/dist/ssr/CaretLeft'
import { CaretRightIcon } from '@phosphor-icons/react/dist/ssr/CaretRight'
import { PauseIcon } from '@phosphor-icons/react/dist/ssr/Pause'
import { PlayIcon } from '@phosphor-icons/react/dist/ssr/Play'
import { AnimatePresence, motion, useIsPresent } from 'motion/react'
import type { Locale } from '../../locale-path'
import { cx } from '../../styles/classes'
import { Banner, type BannerProps } from './linked-media'
import styles from './banner-carousel.module.scss'

const copy = {
  en: {
    featured: 'Featured recommendations', carousel: 'carousel', slide: 'slide', previous: 'Previous banner',
    next: 'Next banner', pause: 'Pause rotation', play: 'Resume rotation', show: (n: number) => 'Show banner ' + n,
  },
  zh: {
    featured: '精选推荐', carousel: '轮播', slide: '幻灯片', previous: '上一个推荐',
    next: '下一个推荐', pause: '暂停轮播', play: '恢复轮播', show: (n: number) => '显示第 ' + n + ' 个推荐',
  },
}

export function BannerCarousel({ items, locale, className }: {
  items: readonly BannerProps[]
  locale: Locale
  className?: string
}) {
  const [selection, setSelection] = useState({ index: 0, direction: 1 })
  const [paused, setPaused] = useState(false)
  const [hovered, setHovered] = useState(false)
  const [focused, setFocused] = useState(false)
  const [hidden, setHidden] = useState(false)
  const [reduced, setReduced] = useState(false)
  const touch = useRef<{ x: number; y: number } | null>(null)
  const swipedAt = useRef(0)
  const pagination = useRef<HTMLDivElement>(null)
  const count = items.length
  const index = selection.index < count ? selection.index : 0
  const rotates = count > 1 && !reduced && !paused && !hovered && !focused && !hidden
  const text = copy[locale]

  function move(offset: number) {
    setSelection(previous => ({ index: (previous.index % count + offset + count) % count, direction: offset }))
  }

  useEffect(() => {
    const preference = window.matchMedia('(prefers-reduced-motion: reduce)')
    const updateMotion = () => setReduced(preference.matches)
    const updateVisibility = () => setHidden(document.hidden)
    updateMotion()
    updateVisibility()
    preference.addEventListener('change', updateMotion)
    document.addEventListener('visibilitychange', updateVisibility)
    return () => {
      preference.removeEventListener('change', updateMotion)
      document.removeEventListener('visibilitychange', updateVisibility)
    }
  }, [])

  useEffect(() => {
    if (!rotates) return
    const timeout = window.setTimeout(() => {
      if (!document.hidden) setSelection({ index: (index + 1) % count, direction: 1 })
    }, 6000)
    return () => window.clearTimeout(timeout)
  }, [rotates, index, count])

  if (!count) return null
  const item = items[index]
  const direction = reduced ? 0 : selection.direction

  function keyDown(event: KeyboardEvent<HTMLElement>) {
    if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return
    event.preventDefault()
    const offset = event.key === 'ArrowLeft' ? -1 : 1
    if (event.target instanceof HTMLAnchorElement || pagination.current?.contains(event.target as Node)) {
      pagination.current?.querySelectorAll('button')[(index + offset + count) % count]?.focus()
    }
    move(offset)
  }

  function touchStart(event: TouchEvent<HTMLElement>) {
    const start = event.touches.length === 1 ? event.touches[0] : undefined
    touch.current = start ? { x: start.clientX, y: start.clientY } : null
    swipedAt.current = 0
  }

  function touchEnd(event: TouchEvent<HTMLElement>) {
    const start = touch.current
    const end = event.changedTouches[0]
    touch.current = null
    if (!start || !end) return
    const dx = end.clientX - start.x
    if (Math.abs(dx) < 44 || Math.abs(dx) <= Math.abs(end.clientY - start.y)) return
    swipedAt.current = Date.now()
    move(dx < 0 ? 1 : -1)
  }

  return <section className={cx(styles.carousel, className)} aria-label={text.featured} aria-roledescription={text.carousel}
    onPointerEnter={event => { if (event.pointerType === 'mouse') setHovered(true) }}
    onPointerLeave={event => { if (event.pointerType === 'mouse') setHovered(false) }}
    onFocus={() => setFocused(true)} onBlur={event => { if (!event.currentTarget.contains(event.relatedTarget)) setFocused(false) }}
    onKeyDown={count > 1 ? keyDown : undefined}
    onTouchStart={count > 1 ? touchStart : undefined} onTouchEnd={count > 1 ? touchEnd : undefined}
    onTouchCancel={() => { touch.current = null }}
    onClickCapture={event => {
      if (Date.now() - swipedAt.current >= 400 || event.detail === 0) return
      swipedAt.current = 0
      event.preventDefault()
      event.stopPropagation()
    }}>
    <div className={styles.viewport}>
      <AnimatePresence initial={false} custom={direction}>
        <Slide key={index} item={item} index={index} count={count} label={text.slide} direction={direction} />
      </AnimatePresence>
    </div>
    {count > 1 && <>
      <span className={styles.announcement} aria-live={rotates ? 'off' : 'polite'}>{item.alt} ({index + 1}/{count})</span>
      <button type="button" className={cx(styles.action, styles.previous)} aria-label={text.previous} onClick={() => move(-1)}>
        <CaretLeftIcon size={20} aria-hidden="true" />
      </button>
      <button type="button" className={cx(styles.action, styles.next)} aria-label={text.next} onClick={() => move(1)}>
        <CaretRightIcon size={20} aria-hidden="true" />
      </button>
      <div className={styles.pagination} ref={pagination}>
        {items.map(({ href, src }, target) => <button type="button" key={href + src} aria-label={text.show(target + 1)}
          aria-current={index === target ? 'true' : undefined}
          onClick={() => setSelection({ index: target, direction: target < index ? -1 : 1 })}><span /></button>)}
      </div>
      {!reduced && <button type="button" className={cx(styles.action, styles.rotation)}
        aria-label={paused ? text.play : text.pause} onClick={() => setPaused(value => !value)}>
        {paused ? <PlayIcon size={14} aria-hidden="true" /> : <PauseIcon size={14} aria-hidden="true" />}
      </button>}
    </>}
  </section>
}

function Slide({ item, index, count, label, direction }: {
  item: BannerProps; index: number; count: number; label: string; direction: number
}) {
  const present = useIsPresent()
  return <motion.div className={styles.slide} role="group" aria-roledescription={label} aria-label={index + 1 + ' / ' + count}
    inert={!present} aria-hidden={!present || undefined} custom={direction}
    initial="enter" animate="active" exit="exit"
    variants={{
      enter: (offset: number) => ({ x: offset * 100 + '%' }),
      active: { x: '0%' },
      exit: (offset: number) => ({ x: -offset * 100 + '%' }),
    }}
    transition={{ duration: direction ? 0.3 : 0, ease: [0.22, 0.61, 0.36, 1] }}>
    <Banner {...item} fit="cover" />
  </motion.div>
}
