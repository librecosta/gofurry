import type { ComponentProps } from 'react'
import type { DragControls } from 'motion/react'
import { ArrowDownIcon } from '@phosphor-icons/react/dist/ssr/ArrowDown'
import { ArrowUpIcon } from '@phosphor-icons/react/dist/ssr/ArrowUp'
import { DotsSixVerticalIcon } from '@phosphor-icons/react/dist/ssr/DotsSixVertical'
import { cx } from '../../styles/classes'
import type { SortDirection } from './sort-order'
import styles from './sortable-list.module.scss'

export function SortableAction({ className, ...props }: ComponentProps<'button'>) {
  return <button type="button" {...props} className={cx(styles.action, className)} />
}

export function SortableHandle({ drag, move, label, description }: {
  drag: DragControls; move: (direction: SortDirection) => void; label: string; description?: string
}) {
  return <SortableAction className={styles.handle} aria-label={label} aria-describedby={description} aria-keyshortcuts="ArrowUp ArrowDown"
    onPointerDown={event => { if (event.button === 0) drag.start(event) }}
    onKeyDown={event => {
      if (event.key !== 'ArrowUp' && event.key !== 'ArrowDown') return
      event.preventDefault()
      move(event.key === 'ArrowUp' ? -1 : 1)
    }}><DotsSixVerticalIcon size={18} aria-hidden="true" /></SortableAction>
}

export function SortableMoves({ first, last, up, down, move }: {
  first: boolean; last: boolean; up: string; down: string; move: (direction: SortDirection) => void
}) {
  return <>
    <SortableAction disabled={first} aria-label={up} onClick={() => move(-1)}><ArrowUpIcon size={15} aria-hidden="true" /></SortableAction>
    <SortableAction disabled={last} aria-label={down} onClick={() => move(1)}><ArrowDownIcon size={15} aria-hidden="true" /></SortableAction>
  </>
}
