import { ArrowDownIcon } from '@phosphor-icons/react/dist/csr/ArrowDown'
import { ArrowUpIcon } from '@phosphor-icons/react/dist/csr/ArrowUp'
import { ArrowsDownUpIcon } from '@phosphor-icons/react/dist/csr/ArrowsDownUp'
import type { ComponentPropsWithRef, CSSProperties, ReactNode } from 'react'
import type { Locale } from '../../i18n/preferences'
import { ScrollArea } from '../components/ScrollArea'
import { Tooltip, TooltipProvider } from '../floating/Tooltip'
import { useClippedLabel } from '../navigation/useClippedLabel'
import styles from './Table.module.scss'

export type TableProps = ComponentPropsWithRef<'table'> & {
  caption: string
  hideCaption?: boolean
  size?: 'sm' | 'md' | 'lg'
  maxBlockSize?: number | string
  stickyHeader?: boolean
  minInlineSize?: CSSProperties['minInlineSize']
}

export function Table({
  caption,
  hideCaption,
  size = 'md',
  minInlineSize,
  maxBlockSize,
  stickyHeader,
  style,
  className,
  children,
  onFocus,
  ...props
}: TableProps) {
  if (!caption.trim()) throw new Error('Table requires a non-empty caption')
  return (
    <div
      className={styles.frame}
      data-size={size}
      data-sticky-header={(!!maxBlockSize && stickyHeader) || undefined}
      style={
        {
          '--table-limit': typeof maxBlockSize === 'number' ? maxBlockSize + 'px' : maxBlockSize,
        } as CSSProperties
      }
    >
      <ScrollArea axis={maxBlockSize ? 'both' : 'horizontal'} label={caption} className={styles.viewport}>
        <TooltipProvider>
          <table
            {...props}
            onFocus={event => {
              onFocus?.(event)
              const target = event.target
              // The browser may leave a partially visible Tab target behind a pinned cell.
              if (
                !event.defaultPrevented &&
                event.currentTarget.contains(target) &&
                target.matches(':focus-visible')
              ) {
                target.scrollIntoView({ block: 'nearest', inline: 'nearest' })
              }
            }}
            className={[styles.table, className].filter(Boolean).join(' ')}
            data-size={size}
            style={{ minInlineSize, ...style }}
          >
            <caption className={hideCaption ? styles.hidden : undefined}>{caption}</caption>
            {children}
          </table>
        </TooltipProvider>
      </ScrollArea>
    </div>
  )
}

// Use inside a composite cell to truncate only the name, leaving media and actions intact.
export function TableText({ children }: { children: string }) {
  const [ref, clipped] = useClippedLabel(children)
  return (
    <Tooltip label={children} disabled={!clipped}>
      <span className={styles.text} ref={ref}>
        {children}
      </span>
    </Tooltip>
  )
}

type CellContent =
  { overflow: 'truncate'; children: string } | { overflow?: 'wrap' | 'nowrap'; children?: ReactNode }

type CellProps<T extends 'th' | 'td'> = Omit<ComponentPropsWithRef<T>, 'align' | 'children'> &
  CellContent & {
    align?: 'start' | 'center' | 'end'
    sticky?: 'start' | 'end'
    verticalAlign?: 'middle' | 'top'
  }

export function TableHeaderCell({
  scope = 'col',
  align,
  verticalAlign,
  sticky,
  overflow,
  children,
  ...props
}: CellProps<'th'>) {
  return (
    <th
      {...props}
      scope={scope}
      data-sticky={sticky}
      data-align={align}
      data-vertical={verticalAlign}
      data-overflow={overflow}
    >
      {overflow === 'truncate' ? <TableText>{children}</TableText> : children}
    </th>
  )
}

export function TableCell({ align, verticalAlign, sticky, overflow, children, ...props }: CellProps<'td'>) {
  return (
    <td
      {...props}
      data-sticky={sticky}
      data-align={align}
      data-vertical={verticalAlign}
      data-overflow={overflow}
    >
      {overflow === 'truncate' ? <TableText>{children}</TableText> : children}
    </td>
  )
}

export type SortDirection = 'asc' | 'desc'

type SortProps = Omit<CellProps<'th'>, 'children' | 'overflow' | 'scope' | 'aria-sort' | 'onSort'> & {
  children: string
  direction?: SortDirection
  defaultDirection?: SortDirection
  disabled?: boolean
  locale?: Locale
  onSort: (next: SortDirection) => void
}

// Keep aria-sort and the button's next action tied to the same controlled value.
export function TableSortHeader({
  direction,
  defaultDirection = 'asc',
  onSort,
  children,
  disabled,
  locale = 'en',
  ...cell
}: SortProps) {
  const next = direction ? (direction === 'asc' ? 'desc' : 'asc') : defaultDirection
  const action =
    locale === 'zh'
      ? next === 'asc'
        ? '升序排列'
        : '降序排列'
      : next === 'asc'
        ? 'Sort ascending'
        : 'Sort descending'
  const Icon = direction === 'asc' ? ArrowUpIcon : direction === 'desc' ? ArrowDownIcon : ArrowsDownUpIcon
  return (
    <TableHeaderCell {...cell} aria-sort={direction && (direction === 'asc' ? 'ascending' : 'descending')}>
      <button
        className={styles.sort}
        type="button"
        disabled={disabled}
        aria-label={children + ' · ' + action}
        onClick={() => onSort(next)}
      >
        {children}
        <Icon aria-hidden="true" />
      </button>
    </TableHeaderCell>
  )
}

export function TableRow({ selected, ...props }: ComponentPropsWithRef<'tr'> & { selected?: boolean }) {
  return <tr {...props} data-selected={selected || undefined} />
}
