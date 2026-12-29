import type { Locale } from '../../i18n/preferences'
import { progressValue, usageValues, type UsageTone } from './bar-values'
import styles from './Progress.module.scss'

type BarProps = {
  size?: 'sm' | 'md' | 'lg'
  'aria-label': string
  'aria-valuetext'?: string
}
export type ProgressBarProps = BarProps & {
  max?: number
  status?: 'running' | 'paused' | 'success' | 'error' | 'disabled'
} & ({ value: number; indeterminate?: boolean } | { indeterminate: true; value?: never })

export function ProgressBar({
  value,
  max,
  size = 'md',
  indeterminate,
  status = 'running',
  ...aria
}: ProgressBarProps) {
  const current = indeterminate ? null : progressValue(value ?? 0, max)
  return (
    <div
      {...aria}
      role="progressbar"
      aria-valuemin={current ? 0 : undefined}
      aria-valuemax={current?.max}
      aria-valuenow={current?.value}
      aria-disabled={status === 'disabled' || undefined}
      data-size={size}
      data-status={status}
      className={styles.track}
    >
      {current ? (
        <span
          className={styles.fill}
          data-smooth={(current.ratio > 0 && current.ratio < 1 && status === 'running') || undefined}
          style={{ transform: 'translateX(' + (current.ratio - 1) * 100 + '%)' }}
        />
      ) : (
        <span key="pending" className={styles.pending} />
      )}
    </div>
  )
}

export type UsageBarProps = BarProps & {
  used: number
  reserved?: number
  limit: number | null
  tone?: UsageTone
  locale?: Locale
  formatValue?: (value: number) => string
}

export function UsageBar({
  used,
  reserved = 0,
  limit,
  tone,
  size = 'md',
  locale = 'en',
  formatValue,
  'aria-label': label,
  'aria-valuetext': text,
}: UsageBarProps) {
  const values = usageValues(used, reserved, limit)
  if (!values) return null
  const format = formatValue ?? new Intl.NumberFormat(locale).format
  const [usedLabel, reservedLabel, availableLabel] =
    locale === 'zh' ? ['已用', '已预留', '可用'] : ['Used', 'Reserved', 'Available']
  const description =
    text ??
    [
      usedLabel + ' ' + format(used) + ' / ' + format(values.limit),
      reservedLabel + ' ' + format(reserved),
      availableLabel + ' ' + format(values.available),
    ].join(' · ')
  return (
    <div
      role="meter"
      aria-label={label}
      aria-valuemin={0}
      aria-valuemax={values.limit}
      aria-valuenow={values.occupied}
      aria-valuetext={description}
      data-size={size}
      data-tone={tone ?? values.tone}
      className={styles.track}
    >
      <span style={{ width: values.usedRatio * 100 + '%' }} />
      {values.reservedRatio > 0 && (
        <span className={styles.reserved} style={{ width: values.reservedRatio * 100 + '%' }} />
      )}
    </div>
  )
}
