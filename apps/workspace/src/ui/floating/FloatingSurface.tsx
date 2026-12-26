import type { ComponentPropsWithRef } from 'react'
import styles from './Floating.module.scss'

// Spread on the Base UI Positioner inside a design-scoped Portal.
export const floatingPosition = {
  positionMethod: 'fixed',
  sideOffset: 6,
  collisionPadding: 8,
  className: styles.positioner,
} as const

export function FloatingSurface({ className, ...props }: ComponentPropsWithRef<'div'>) {
  return (
    <div
      {...props}
      data-surface="elevated"
      className={[styles.surface, className].filter(Boolean).join(' ')}
    />
  )
}
