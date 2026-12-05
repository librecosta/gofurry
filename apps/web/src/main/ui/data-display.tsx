import { useId, type ReactNode } from 'react'
import type { FeedbackTone } from './feedback'
import styles from './data-display.module.scss'

export function Tag({ children }: { children: ReactNode }) {
  return <span className={styles.tag}>{children}</span>
}

export function Status({ children, tone = 'neutral', variant = 'soft' }: {
  children: ReactNode
  tone?: FeedbackTone
  variant?: 'soft' | 'dot'
}) {
  return <span className={styles.status} data-tone={tone} data-variant={variant}>
    {variant === 'dot' && <span className={styles.dot} aria-hidden="true" />}
    {children}
  </span>
}

type DisplaySize = 'default' | 'compact'

export function DescriptionList({ items, layout = 'horizontal', size = 'default' }: {
  items: readonly { label: string; value: ReactNode; numeric?: boolean }[]
  layout?: 'horizontal' | 'stacked'
  size?: DisplaySize
}) {
  return <dl className={styles.descriptionList} data-layout={layout} data-size={size}>
    {items.map(({ label, value, numeric }) => <div className={styles.descriptionItem} key={label}>
      <dt>{label}</dt>
      <dd data-numeric={numeric || undefined}>{value}</dd>
    </div>)}
  </dl>
}

export function Metric({ label, value, unit, description, size = 'default' }: {
  label: string
  value: string | number
  unit?: string
  description?: ReactNode
  size?: DisplaySize
}) {
  return <div className={styles.metric} data-size={size}>
    <span className={styles.metricLabel}>{label}</span>
    <div className={styles.metricReading}>
      <span className={styles.metricValue}>{value}</span>
      {unit && <> <span className={styles.metricUnit}>{unit}</span></>}
    </div>
    {description != null && <div className={styles.metricDescription}>{description}</div>}
  </div>
}

export function Table({ children, caption, size = 'default', minInlineSize }: {
  children: ReactNode
  caption: string
  size?: DisplaySize
  minInlineSize?: number | string
}) {
  const captionId = useId()
  return <div className={styles.tableViewport} tabIndex={0} role="region" aria-labelledby={captionId}>
    <table className={styles.table} data-size={size} style={{ minInlineSize }}>
      <caption id={captionId}>{caption}</caption>
      {children}
    </table>
  </div>
}
