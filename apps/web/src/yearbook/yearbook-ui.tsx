import { CaretDownIcon } from '@phosphor-icons/react/dist/ssr/CaretDown'
import type { ReactNode } from 'react'
import type { Locale } from '../locale-path'
import { SectionHeader } from '../main/ui/editorial'
import styles from './channel-yearbook.module.scss'

type DistributionEntry = { id: string; label: string; value: number; unknown?: boolean; icon?: ReactNode }

export function YearbookDistribution({ title, entries, total, locale }: {
  title: string; entries: DistributionEntry[]; total: number; locale: Locale
}) {
  if (!entries.length || !total) return null
  const number = new Intl.NumberFormat(locale)
  const percent = new Intl.NumberFormat(locale, { style: 'percent', maximumFractionDigits: 1 })
  return <div>
    <SectionHeader as="h3" variant="compact" title={title} />
    <dl className={styles.distribution}>{entries.map(({ id, label, value, unknown, icon }) => {
      const proportion = value / total
      return <div key={id}>
        <dt>{icon && <span aria-hidden="true">{icon}</span>}{label}</dt>
        <dd>{number.format(value)} / {number.format(total)} · {percent.format(proportion)}</dd>
        <div className={styles.bar} aria-hidden="true" data-unknown={unknown || undefined}>
          <span style={{ inlineSize: String(100 * proportion) + '%' }} />
        </div>
      </div>
    })}</dl>
  </div>
}

export function YearbookDetails({ label, children }: { label: string; children: ReactNode }) {
  return <details className={styles.details}>
    <summary><CaretDownIcon size={14} aria-hidden="true" />{label}</summary>
    {children}
  </details>
}
