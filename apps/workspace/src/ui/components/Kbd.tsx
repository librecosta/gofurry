import type { ComponentPropsWithRef } from 'react'
import styles from './Kbd.module.scss'

export function Kbd({ className, ...props }: ComponentPropsWithRef<'kbd'>) {
  return <kbd {...props} className={[styles.key, className].filter(Boolean).join(' ')} />
}
