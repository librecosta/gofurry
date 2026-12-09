import { useId, type ReactNode } from 'react'
import { FireSimpleIcon } from '@phosphor-icons/react/dist/ssr/FireSimple'
import type { Locale } from '../../locale-path'
import type { CategoricalPalette } from './categorical-colors'
import type { FeedbackTone } from './feedback'
import styles from './data-display.module.scss'

export function Tag({ children, palette }: { children: ReactNode; palette?: CategoricalPalette }) {
  return <span className={styles.tag} style={palette && {
    backgroundColor: `var(--category-${palette}-surface)`,
    color: `var(--category-${palette}-text)`,
  }}>{children}</span>
}

export function HeatScore({ value, locale, size }: { value?: number; locale: Locale; size?: 'metric' }) {
  if (value === undefined) return null
  const formatted = value.toLocaleString(locale)
  const label = locale === 'zh' ? `近 7 日热度指数：${formatted}` : `7-day popularity score: ${formatted}`
  return <span className={styles.heatScore} data-size={size} role="img" aria-label={label}>
    <FireSimpleIcon size={14} aria-hidden />
    <span>{formatted}</span>
  </span>
}

export function Status({ children, tone = 'neutral', variant = 'soft' }: {
  children: ReactNode
  tone?: FeedbackTone
  variant?: 'soft' | 'dot' | 'text'
}) {
  return <span className={styles.status} data-tone={tone} data-variant={variant}>
    {variant === 'dot' && <span className={styles.dot} aria-hidden="true" />}
    {children}
  </span>
}

type DisplaySize = 'default' | 'compact'

export function DescriptionList({ items, layout = 'horizontal', size = 'default' }: {
  items: readonly { label: string; value: ReactNode; numeric?: boolean }[]
  layout?: 'horizontal' | 'compact-labels' | 'stacked'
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
  value: ReactNode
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

export function Table({ children, caption, hideCaption, size = 'default', variant = 'plain', minInlineSize }: {
  children: ReactNode
  caption: string
  hideCaption?: boolean
  size?: DisplaySize
  variant?: 'plain' | 'striped'
  minInlineSize?: number | string
}) {
  const captionId = useId()
  return <div className={styles.tableViewport} tabIndex={0} role="region" aria-labelledby={captionId}>
    <table className={styles.table} data-size={size} data-variant={variant} style={{ minInlineSize }}>
      <caption id={captionId} className={hideCaption ? styles.hiddenCaption : undefined}>{caption}</caption>
      {children}
    </table>
  </div>
}
