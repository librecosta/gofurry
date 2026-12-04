import styles from './pagination.module.scss'
import { cx } from '../../styles/classes'

export function StartPagination({ page, pages, previous, next, onChange, disabled, className, buttonClassName }: {
  page: number; pages: number; previous: string; next: string; onChange: (page: number) => void
  disabled?: boolean; className?: string; buttonClassName?: string
}) {
  return <footer className={cx(styles.pager, className)}>
    <button type="button" className={buttonClassName} disabled={disabled || page <= 1} onClick={() => onChange(page - 1)}>{previous}</button>
    <span aria-live="polite">{page} / {pages}</span>
    <button type="button" className={buttonClassName} disabled={disabled || page >= pages} onClick={() => onChange(page + 1)}>{next}</button>
  </footer>
}
