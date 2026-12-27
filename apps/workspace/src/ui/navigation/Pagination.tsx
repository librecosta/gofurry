import { useLayoutEffect, useRef, useState, type CSSProperties } from 'react'
import { CaretLeftIcon } from '@phosphor-icons/react/dist/csr/CaretLeft'
import { CaretRightIcon } from '@phosphor-icons/react/dist/csr/CaretRight'
import type { Locale } from '../../i18n/preferences'
import { Button, IconButton } from '../actions/Actions'
import { currentPage, pageNumbers, type PageSlots } from './paginationRange'
import styles from './Pagination.module.scss'

export type PaginationProps = {
  page: number
  pageCount: number
  onPageChange: (page: number) => void
  variant?: 'numbered' | 'compact'
  size?: 'sm' | 'md'
  disabled?: boolean
  locale?: Locale
  label?: string
  className?: string
}

export function Pagination({
  page,
  pageCount,
  onPageChange,
  variant = 'numbered',
  size = 'md',
  disabled,
  locale = 'en',
  label,
  className,
}: PaginationProps) {
  const zh = locale === 'zh'
  const current = currentPage(page, pageCount)
  const nav = useRef<HTMLElement>(null)
  const measure = useRef<HTMLSpanElement>(null)
  const previous = useRef<HTMLButtonElement>(null)
  const lastFocus = useRef<HTMLButtonElement | null>(null)
  const [slots, setSlots] = useState<PageSlots | 0>(7)
  const numbered = variant === 'numbered' && slots

  // Observe the available width and a single stable slot, independent of the rendered page window.
  useLayoutEffect(() => {
    const root = nav.current
    const sample = measure.current
    const arrow = previous.current
    if (!root || !sample || !arrow) return
    const resize = () => {
      const gap = parseFloat(getComputedStyle(root).columnGap)
      const step =
        arrow.getBoundingClientRect().width + 2 * parseFloat(getComputedStyle(arrow).marginInlineStart)
      const width = root.getBoundingClientRect().width - 2 * (step + gap)
      const unit = sample.getBoundingClientRect().width
      const fits = (limit: PageSlots) => {
        const count = Math.min(pageCount, limit)
        return count * unit + (count - 1) * gap <= width
      }
      setSlots(fits(7) ? 7 : fits(5) ? 5 : 0)
    }
    resize()
    const observer = new ResizeObserver(resize)
    observer.observe(root)
    observer.observe(sample)
    return () => observer.disconnect()
  }, [variant, size, pageCount])

  useLayoutEffect(() => {
    const button = lastFocus.current
    if (!button || (button.isConnected && !button.disabled)) return
    lastFocus.current = null
    if (document.activeElement === document.body || document.activeElement === button) {
      const target =
        nav.current?.querySelector<HTMLButtonElement>('button[aria-current]:enabled') ??
        nav.current?.querySelector<HTMLButtonElement>('button:enabled')
      target?.focus({ preventScroll: true })
    }
  })

  if (!current) return null
  function request(next: number) {
    if (!disabled && next !== current && next >= 1 && next <= pageCount) onPageChange(next)
  }
  const pageName = (n: number) => (zh ? '第 ' + n + ' 页' : 'Page ' + n)
  return (
    <nav
      ref={nav}
      aria-label={label ?? (zh ? '分页' : 'Pagination')}
      aria-disabled={disabled || undefined}
      className={[styles.pagination, className].filter(Boolean).join(' ')}
      data-size={size}
      data-variant={numbered ? 'numbered' : 'compact'}
      style={
        {
          '--digits': String(pageCount).length,
          '--columns': variant === 'numbered' ? Math.min(7, pageCount) : undefined,
        } as CSSProperties
      }
      onFocus={event => {
        if (event.target instanceof HTMLButtonElement) lastFocus.current = event.target
      }}
      onBlur={event => {
        if (event.relatedTarget) lastFocus.current = null
      }}
    >
      {variant === 'numbered' && <span aria-hidden="true" ref={measure} className={styles.measure} />}
      <IconButton
        ref={previous}
        size={size}
        aria-label={zh ? '上一页' : 'Previous page'}
        disabled={disabled || current === 1}
        onClick={() => request(current - 1)}
      >
        <CaretLeftIcon />
      </IconButton>
      {numbered ? (
        pageNumbers(current, pageCount, numbered).map(n =>
          typeof n === 'number' ? (
            <Button
              key={n}
              className={styles.number}
              variant="ghost"
              size={size}
              disabled={disabled}
              aria-label={pageName(n)}
              aria-current={n === current ? 'page' : undefined}
              onClick={() => request(n)}
            >
              {n}
            </Button>
          ) : (
            <span className={styles.gap} key={n} aria-hidden="true">
              …
            </span>
          ),
        )
      ) : (
        <output
          className={styles.counter}
          aria-current="page"
          aria-label={
            zh ? '第 ' + current + ' 页，共 ' + pageCount + ' 页' : 'Page ' + current + ' of ' + pageCount
          }
        >
          <strong>{current}</strong> / <span>{pageCount}</span>
        </output>
      )}
      <IconButton
        size={size}
        aria-label={zh ? '下一页' : 'Next page'}
        disabled={disabled || current === pageCount}
        onClick={() => request(current + 1)}
      >
        <CaretRightIcon />
      </IconButton>
    </nav>
  )
}
