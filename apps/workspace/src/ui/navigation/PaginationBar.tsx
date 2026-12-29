import { Select } from '../fields/Select'
import { Pagination, type PaginationProps } from './Pagination'
import { pageRange } from './paginationRange'
import styles from './Pagination.module.scss'

export type PaginationBarProps = Omit<PaginationProps, 'pageCount'> & {
  total: number
  pageSize: number
  summary?: 'total' | 'range' | 'none'
  pageSizes?: readonly number[]
  onPageSizeChange?: (size: number) => void
}

export function PaginationBar({
  total,
  pageSize,
  summary = 'total',
  pageSizes,
  onPageSizeChange,
  className,
  ...props
}: PaginationBarProps) {
  const { pageCount, total: count, start, end } = pageRange(props.page, total, pageSize)
  const zh = props.locale === 'zh'
  const format = new Intl.NumberFormat(props.locale ?? 'en').format
  const range = summary === 'range' && start > 0
  const amount = format(count)
  const interval = format(start) + '–' + format(end)
  const description = zh
    ? (range ? '第 ' + interval + ' 项，' : '') + '共 ' + amount + ' 项'
    : (range ? interval + ' of ' : '') + amount + (count === 1 ? ' item' : ' items')
  return (
    <div className={[styles.bar, className].filter(Boolean).join(' ')}>
      {summary !== 'none' && <span className={styles.summary}>{description}</span>}
      {!!pageSizes?.length && onPageSizeChange && (
        <Select
          variant="ghost"
          size={props.size}
          label={zh ? '每页数量' : 'Items per page'}
          hideLabel
          value={String(pageSize)}
          disabled={props.disabled}
          options={pageSizes.map(size => ({
            value: String(size),
            label: zh ? '每页 ' + format(size) + ' 项' : format(size) + ' per page',
          }))}
          onValueChange={value => onPageSizeChange(Number(value))}
        />
      )}
      <Pagination {...props} pageCount={pageCount} />
    </div>
  )
}
