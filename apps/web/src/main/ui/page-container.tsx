import type { ComponentPropsWithRef } from 'react'
import { cx } from '../../styles/classes'
import styles from './page-container.module.scss'

export function PageContainer({ className, ...props }: ComponentPropsWithRef<'div'>) {
  return <div {...props} className={cx(styles.container, className)} />
}
