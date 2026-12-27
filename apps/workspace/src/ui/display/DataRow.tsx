import type { ReactNode } from 'react'
import styles from './DataRow.module.scss'

export function DataList({ children, className }: { children: ReactNode; className?: string }) {
  return <dl className={[styles.data, className].filter(Boolean).join(' ')}>{children}</dl>
}

export type DataRowProps = {
  label: string
  children: ReactNode
  layout?: 'horizontal' | 'stacked'
  align?: 'start' | 'end'
  action?: ReactNode
}

export function DataRow({ label, children, layout = 'horizontal', align, action }: DataRowProps) {
  return (
    <div className={styles.row} data-layout={layout}>
      <dt>{label}</dt>
      <dd>
        <div className={styles.value} data-align={align}>
          {children}
        </div>
        {action && <div className={styles.action}>{action}</div>}
      </dd>
    </div>
  )
}
