import { createContext, type ComponentPropsWithRef } from 'react'
import type { ButtonProps } from './Actions'
import styles from './ActionGroups.module.scss'

type GroupOptions = {
  size?: ButtonProps['size']
  variant?: 'outline' | 'secondary'
  disabled?: boolean
}

export type ButtonGroupProps = Omit<ComponentPropsWithRef<'div'>, 'role'> &
  GroupOptions &
  ({ 'aria-label': string } | { 'aria-labelledby': string })

// Propagate through fragments and Tooltip triggers without cloning or replacing refs.
export const ButtonGroupContext = createContext<GroupOptions | null>(null)

export function ButtonGroup({
  variant = 'outline',
  size = 'md',
  disabled,
  className,
  children,
  ...props
}: ButtonGroupProps) {
  if (!props['aria-label']?.trim() && !props['aria-labelledby']?.trim()) {
    throw new Error('ButtonGroup requires an accessible name')
  }
  return (
    <div
      {...props}
      role="group"
      aria-disabled={disabled || undefined}
      data-joined={variant}
      className={[styles.joined, className].filter(Boolean).join(' ')}
    >
      <ButtonGroupContext value={{ variant, size, disabled }}>{children}</ButtonGroupContext>
    </div>
  )
}
