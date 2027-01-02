import type { ComponentPropsWithRef } from 'react'
import { cx } from '../../styles/classes'
import styles from './page-container.module.scss'

export function PageContainer({ as: Tag = 'div', flush, className, ...props }: ComponentPropsWithRef<'div'> & { as?: 'div' | 'main'; flush?: boolean }) {
  return <Tag {...props} className={cx(styles.container, !flush && styles.inset, className)} />
}
