import type { ComponentPropsWithRef } from 'react'
import styles from './ActionGroups.module.scss'

export function ActionRow({ className, ...props }: ComponentPropsWithRef<'div'>) {
  return <div {...props} className={[styles.row, className].filter(Boolean).join(' ')} />
}
