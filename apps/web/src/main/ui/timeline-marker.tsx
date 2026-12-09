import type { Locale } from '../../locale-path'
import { formatTimelineDate } from './timeline-date'
import styles from './timeline-marker.module.scss'

export function TimelineMarker({ date, locale, variant = 'centered' }: {
  date: string; locale: Locale; variant?: 'centered' | 'open'
}) {
  return <p className={styles.marker} data-variant={variant} lang={locale}>
    <span>
      <strong>{locale === 'zh' ? '现在' : 'NOW'}</strong>
      <time dateTime={date}>{formatTimelineDate(date, locale)} UTC</time>
    </span>
  </p>
}
