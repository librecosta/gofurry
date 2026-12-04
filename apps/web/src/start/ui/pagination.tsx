import { CaretLeftIcon } from '@phosphor-icons/react/dist/ssr/CaretLeft'
import { CaretRightIcon } from '@phosphor-icons/react/dist/ssr/CaretRight'
import { useStartMessages } from '../messages'
import styles from './pagination.module.scss'
import { cx } from '../../styles/classes'

export function StartPagination({ page, pages, variant, onChange, disabled, className, label }: {
  page: number; pages: number; variant: 'numbered' | 'compact'; onChange: (page: number) => void
  disabled?: boolean; className?: string; label?: string
}) {
  const m = useStartMessages().pagination
  return <nav aria-label={label ?? m.label} className={cx(styles.pager, className)}>
    <button type="button" className={styles.button} aria-label={m.previous} disabled={disabled || page <= 1} onClick={() => onChange(page - 1)}>
      <CaretLeftIcon size={14} aria-hidden="true" />
    </button>
    <span className={styles.pageStatus} role="status">{m.status(page, pages)}</span>
    {variant === 'compact' ? <span aria-hidden="true" className={styles.counter}>{page} / {pages}</span>
      : pageItems(page, pages).map(item => typeof item === 'number'
        ? <button type="button" key={item} className={cx(styles.button, styles.number)} aria-label={m.jump(item)}
            aria-current={page === item ? 'page' : undefined} disabled={disabled} onClick={() => { if (page !== item) onChange(item) }}>{item}</button>
        : <span key={item} aria-hidden="true" className={styles.gap}>…</span>)}
    <button type="button" className={styles.button} aria-label={m.next} disabled={disabled || page >= pages} onClick={() => onChange(page + 1)}>
      <CaretRightIcon size={14} aria-hidden="true" />
    </button>
  </nav>
}

function pageItems(page: number, pages: number): (number | string)[] {
  if (pages <= 7) return Array.from({ length: pages }, (_, index) => index + 1)

  const visible = page <= 3 || page >= pages - 2
    ? [1, 2, 3, pages - 2, pages - 1, pages]
    : [1, page - 1, page, page + 1, pages]
  return visible.flatMap<number | string>((number, index) => {
    const previous = visible[index - 1] ?? 0
    if (number - previous === 2) return [number - 1, number]
    if (number - previous > 2) return ['gap-' + previous, number]
    return [number]
  })
}
