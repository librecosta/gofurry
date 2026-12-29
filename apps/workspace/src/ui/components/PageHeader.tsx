import { useLayoutEffect, useRef, type ReactNode, type RefObject } from 'react'
import { Button } from '../actions/Actions'
import { FilterChip } from '../choices/FilterChip'
import { Popover } from '../floating/Popover'
import { Tooltip } from '../floating/Tooltip'
import { useClippedLabel } from '../navigation/useClippedLabel'
import styles from './PageHeader.module.scss'

type Group = { children: ReactNode; className?: string; label?: string }

export function PageHeader({
  title,
  as: Heading = 'h2',
  headingTabIndex,
  count,
  extra,
  description,
  actions,
  className,
}: {
  title: string
  as?: 'h1' | 'h2' | 'h3' | 'h4'
  headingTabIndex?: -1
  count?: ReactNode
  extra?: ReactNode
  description?: ReactNode
  actions?: ReactNode
  className?: string
}) {
  const [ref, clipped] = useClippedLabel(title)
  return (
    <header className={[styles.header, className].filter(Boolean).join(' ')}>
      <div className={styles.copy}>
        <div className={styles.line}>
          <Heading tabIndex={headingTabIndex} className={styles.heading}>
            <Tooltip label={title} disabled={!clipped}>
              <span ref={ref}>{title}</span>
            </Tooltip>
          </Heading>
          {count != null && <span className={styles.count}>{count}</span>}
          {extra}
        </div>
        {description && <div className={styles.description}>{description}</div>}
      </div>
      {actions && <div className={styles.actions}>{actions}</div>}
    </header>
  )
}

// Named groups retain normal Tab order, including native search and menu behavior.
export function Toolbar({ label, children, className }: Group & { label: string }) {
  return (
    <div role="group" aria-label={label} className={[styles.toolbar, className].filter(Boolean).join(' ')}>
      {children}
    </div>
  )
}
export function ToolbarGroup({ children, label, className, divider }: Group & { divider?: boolean }) {
  return (
    <div
      role={label ? 'group' : undefined}
      aria-label={label}
      className={[styles.group, className].filter(Boolean).join(' ')}
      data-divider={divider || undefined}
    >
      {children}
    </div>
  )
}

export function AppliedFilters({
  items,
  onRemove,
  onClear,
  maxVisible = 3,
  disabled = false,
  label,
  clearLabel,
  moreLabel,
  returnFocus,
}: {
  items: readonly { id: string; label: string; removeLabel: string }[]
  onRemove: (id: string) => void
  onClear: () => void
  maxVisible?: number
  disabled?: boolean
  label: string
  clearLabel: string
  moreLabel: (count: number) => string
  returnFocus?: RefObject<HTMLElement | null>
}) {
  const limit = Math.max(1, maxVisible)
  const extra = items.length - limit
  const buttons = useRef(new Map<string, HTMLButtonElement>())
  const next = useRef<number | null>(null)
  useLayoutEffect(() => {
    if (next.current === null) return
    const item = items[Math.min(next.current, items.length - 1)]
    const target = item ? buttons.current.get(item.id) : returnFocus?.current
    target?.focus({ preventScroll: true })
    next.current = null
  }, [items, returnFocus])
  if (!items.length) return null
  const chips = items.map(({ id, label, removeLabel }, index) => (
    <FilterChip
      key={id}
      ref={button => {
        if (button) buttons.current.set(id, button)
        else buttons.current.delete(id)
      }}
      size="sm"
      disabled={disabled}
      label={label}
      removeLabel={removeLabel}
      onRemove={() => {
        next.current = index
        onRemove(id)
      }}
    />
  ))
  return (
    <div className={styles.filters} role="group" aria-label={label}>
      <div className={styles.visible}>{chips.slice(0, limit)}</div>
      {extra > 0 && (
        <Popover
          size="sm"
          title={label}
          trigger={
            <Button aria-label={moreLabel(extra)} size="sm" variant="ghost">
              +{extra}
            </Button>
          }
        >
          <div className={styles.extra}>{chips.slice(limit)}</div>
        </Popover>
      )}
      <Button
        size="sm"
        variant="ghost"
        disabled={disabled}
        onClick={() => {
          next.current = 0
          onClear()
        }}
      >
        {clearLabel}
      </Button>
    </div>
  )
}
