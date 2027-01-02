import type { ComponentPropsWithRef } from 'react'
import { cx } from '../../styles/classes'
import styles from './page-container.module.scss'

export function PageContainer({ centered, className, ...props }: ComponentPropsWithRef<'div'> & { centered?: boolean }) {
  return <div {...props} className={cx(styles.container, centered && styles.centered, className)} />
}
