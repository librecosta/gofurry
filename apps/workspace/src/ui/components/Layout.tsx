import type { ComponentProps, ReactNode } from 'react'
import { Tooltip } from './Tooltip'
import styles from './Layout.module.scss'

export function NavigationItem({
  icon,
  selected,
  compact,
  children,
  ...props
}: ComponentProps<'a'> & {
  icon: ReactNode
  selected?: boolean
  compact?: boolean
  children: string
}) {
  if (compact)
    return (
      <Tooltip label={children} side="right">
        <a
          {...props}
          aria-current={selected ? 'page' : undefined}
          aria-label={children}
          className={styles.compact}
        >
          {icon}
        </a>
      </Tooltip>
    )
  return (
    <a {...props} aria-current={selected ? 'page' : undefined} className={styles.item}>
      {icon}
      <span>{children}</span>
    </a>
  )
}

export function PageHeader({ children }: { children: ReactNode }) {
  return <h1 className={styles.title}>{children}</h1>
}

export function Divider({
  orientation = 'horizontal',
  subtle,
  decorative,
}: {
  orientation?: 'horizontal' | 'vertical'
  subtle?: boolean
  decorative?: boolean
}) {
  return (
    <hr
      className={styles.divider}
      aria-hidden={decorative || undefined}
      aria-orientation={orientation === 'vertical' ? orientation : undefined}
      data-subtle={subtle || undefined}
    />
  )
}
