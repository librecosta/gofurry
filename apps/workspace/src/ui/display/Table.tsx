import type { ComponentPropsWithRef, CSSProperties, ReactNode } from 'react'
import { ScrollArea } from '../components/ScrollArea'
import { Tooltip, TooltipProvider } from '../floating/Tooltip'
import { useClippedLabel } from '../navigation/useClippedLabel'
import styles from './Table.module.scss'

export type TableProps = ComponentPropsWithRef<'table'> & {
  caption: string
  hideCaption?: boolean
  size?: 'sm' | 'md' | 'lg'
  minInlineSize?: CSSProperties['minInlineSize']
}

export function Table({
  caption,
  hideCaption,
  size = 'md',
  minInlineSize,
  style,
  className,
  children,
  ...props
}: TableProps) {
  if (!caption.trim()) throw new Error('Table requires a non-empty caption')
  return (
    <ScrollArea axis="horizontal" label={caption} className={styles.viewport}>
      <TooltipProvider>
        <table
          {...props}
          className={[styles.table, className].filter(Boolean).join(' ')}
          data-size={size}
          style={{ minInlineSize, ...style }}
        >
          <caption className={hideCaption ? styles.hidden : undefined}>{caption}</caption>
          {children}
        </table>
      </TooltipProvider>
    </ScrollArea>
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
    verticalAlign?: 'middle' | 'top'
  }

export function TableHeaderCell({
  scope = 'col',
  align,
  verticalAlign,
  overflow,
  children,
  ...props
}: CellProps<'th'>) {
  return (
    <th {...props} scope={scope} data-align={align} data-vertical={verticalAlign} data-overflow={overflow}>
      {overflow === 'truncate' ? <TableText>{children}</TableText> : children}
    </th>
  )
}

export function TableCell({ align, verticalAlign, overflow, children, ...props }: CellProps<'td'>) {
  return (
    <td {...props} data-align={align} data-vertical={verticalAlign} data-overflow={overflow}>
      {overflow === 'truncate' ? <TableText>{children}</TableText> : children}
    </td>
  )
}
