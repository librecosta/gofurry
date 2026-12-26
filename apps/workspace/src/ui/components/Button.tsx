import type { ComponentProps, ReactElement } from 'react'
import { CircleNotchIcon } from '@phosphor-icons/react/dist/csr/CircleNotch'
import styles from './Button.module.scss'

type Props = ComponentProps<'button'> & {
  variant?: 'primary' | 'secondary' | 'ghost' | 'danger'
  size?: 'small' | 'default' | 'large'
  loading?: boolean
}

export function Button({
  type = 'button',
  variant = 'secondary',
  size = 'default',
  loading,
  disabled,
  className,
  children,
  ...props
}: Props) {
  return (
    <button
      {...props}
      type={type}
      disabled={disabled || loading}
      aria-busy={loading || undefined}
      className={[styles.button, styles[variant], styles[size], className].filter(Boolean).join(' ')}
    >
      {loading && <CircleNotchIcon aria-hidden className={styles.spinner} />}
      {children}
    </button>
  )
}

export function IconButton({
  children,
  className,
  ...props
}: Props & { 'aria-label': string; children: ReactElement }) {
  return (
    <Button variant="ghost" {...props} className={[styles.icon, className].filter(Boolean).join(' ')}>
      {!props.loading && children}
    </Button>
  )
}
