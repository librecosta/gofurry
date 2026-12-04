import type { ComponentProps } from 'react'
import { cx } from '../../styles/classes'
import styles from './controls.module.scss'

export function AcrylicInput({ className, ...props }: ComponentProps<'input'>) {
  return <input {...props} className={cx(styles.acrylic, className)} />
}

export function StartTextarea({ className, surface = 'acrylic', ...props }: ComponentProps<'textarea'> & { surface?: 'acrylic' | 'native' }) {
  return <textarea {...props} className={cx(surface === 'acrylic' ? styles.acrylic : styles.nativeField, className)} />
}

export function StartButton({ className, ...props }: ComponentProps<'button'>) {
  return <button type="button" {...props} className={cx(styles.glass, className)} />
}

export function StartIconButton({ className, tone = 'glass', ...props }: ComponentProps<'button'> & { tone?: 'glass' | 'header' }) {
  return <button type="button" {...props} className={cx(styles[tone], className)} />
}
