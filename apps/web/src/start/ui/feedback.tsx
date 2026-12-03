import type { ComponentProps } from 'react'
import { cx } from '../../styles/classes'
import styles from './feedback.module.scss'

export function StartNotice({ className, ...props }: ComponentProps<'p'>) {
  return <p role="status" {...props} className={cx(styles.notice, className)} />
}
