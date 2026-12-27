import type { Icon } from '@phosphor-icons/react'
import styles from './Badge.module.scss'

type Mark = {
  tone?: 'neutral' | 'brand' | 'info' | 'success' | 'warning' | 'danger'
  size?: 'sm' | 'md'
}

export type BadgeProps = Mark & {
  variant?: 'soft' | 'solid' | 'subtle'
} & (
    | { children: string; icon?: Icon; count?: never; max?: never; showZero?: never }
    | { children?: never; icon?: never; count: number; max?: number; showZero?: boolean }
  )

export function Badge({
  tone = 'neutral',
  size = 'md',
  variant = 'soft',
  icon: Icon,
  children,
  count,
  max,
  showZero,
}: BadgeProps) {
  if (count === 0 && !showZero) return null
  const overflow = count !== undefined && max !== undefined && count > max
  return (
    <span
      className={styles.badge}
      data-tone={tone}
      data-size={size}
      data-variant={variant}
      data-count={count !== undefined || undefined}
      role={overflow ? 'img' : undefined}
      aria-label={overflow ? String(count) : undefined}
    >
      {Icon && <Icon aria-hidden="true" />}
      <span>{overflow ? max + '+' : (count ?? children)}</span>
    </span>
  )
}

export type StatusDotProps = Mark &
  ({ children: string; 'aria-label'?: never } | { children?: never; 'aria-label': string })

export function StatusDot({ tone = 'neutral', size = 'md', children, 'aria-label': label }: StatusDotProps) {
  if (!(children ?? label)?.trim()) throw new Error('StatusDot requires a status name')
  return (
    <span
      className={styles.status}
      data-tone={tone}
      data-size={size}
      role={label ? 'img' : undefined}
      aria-label={label}
    >
      <span className={styles.dot} aria-hidden="true" />
      {children && <span>{children}</span>}
    </span>
  )
}
