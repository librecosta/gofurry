import { useRef, useState, type KeyboardEvent } from 'react'
import type { Locale } from '../locale-path'
import type { SitesYearbook } from './channel-data'
import { sitesYearbookCopy } from './sites-messages'
import styles from './sites-yearbook.module.scss'

const dayMs = 86_400_000

export function SitesObservationCalendar({ year, locale, coverage }: {
  year: number; locale: Locale; coverage: SitesYearbook['coverage']['days']
}) {
  const m = sitesYearbookCopy[locale]
  const month = new Intl.DateTimeFormat(locale, { month: 'short', timeZone: 'UTC' })
  const weekday = new Intl.DateTimeFormat(locale, { weekday: 'narrow', timeZone: 'UTC' })
  const date = new Intl.DateTimeFormat(locale, { dateStyle: 'full', timeZone: 'UTC' })
  const number = new Intl.NumberFormat(locale)
  const counts = new Map(coverage.map(item => [item.day, item.sites]))
  const maximum = Math.max(1, ...counts.values())
  const start = Date.parse(`${String(year).padStart(4, '0')}-01-01T00:00:00Z`)
  const end = new Date(start)
  end.setUTCFullYear(year + 1)
  const days = Array.from({ length: (end.getTime() - start) / dayMs }, (_, i) => new Date(start + i * dayMs))
  const [active, setActive] = useState(0)
  const anchor = useRef<HTMLDivElement>(null)

  function navigate(event: KeyboardEvent<HTMLButtonElement>, index: number) {
    const step = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -7, ArrowDown: 7 }[event.key]
    if (step === undefined && event.key !== 'Home' && event.key !== 'End') return
    event.preventDefault()
    const next = Math.max(0, Math.min(days.length - 1, event.key === 'Home' ? 0 : event.key === 'End' ? days.length - 1 : index + (step ?? 0)))
    anchor.current?.querySelector<HTMLButtonElement>(`[data-day-index="${next}"]`)?.focus()
  }

  return <div className={styles.calendar} ref={anchor} role="group" aria-label={m.calendar}>
    <p className={styles.hint}>{m.calendarHint}</p>
    <div className={styles.months}>{Array.from({ length: 12 }, (_, i) => {
      const monthDays = days.filter(day => day.getUTCMonth() === i)
      const first = monthDays[0]
      const offset = (first.getUTCDay() + 6) % 7
      const slots = [...Array<Date | null>(offset).fill(null), ...monthDays]
      return <div key={i}>
        <h3 className={styles.month}>{month.format(first)}</h3>
        <div className={styles.week}>
          {Array.from({ length: 7 }, (_, col) =>
            <span key={col} className={styles.weekday} aria-hidden="true">{weekday.format(Date.UTC(2024, 0, col + 1))}</span>)}
        </div>
        {Array.from({ length: Math.ceil(slots.length / 7) }, (_, week) => <div className={styles.week} key={week}>
          {slots.slice(week * 7, week * 7 + 7).map((day, col) => {
            if (!day) return <span key={col} aria-hidden="true" />
            const iso = day.toISOString().slice(0, 10)
            const count = counts.get(iso)
            const intensity = count === undefined ? 'future' : count === 0 ? 'zero' : String(Math.ceil(4 * count / maximum))
            const index = (day.getTime() - start) / dayMs
            const label = `${date.format(day)} · ${count === undefined ? m.future : m.count(number.format(count))}`
            return <button key={iso} type="button" className={styles.day} tabIndex={active === index ? 0 : -1}
              aria-label={label} data-day-index={index} data-date={iso} data-intensity={intensity} data-sites={count}
              onFocus={() => setActive(index)} onKeyDown={event => navigate(event, index)}>
              <span aria-hidden="true">{day.getUTCDate()}</span>
              <span aria-hidden="true" className={styles.tooltip}>{label}</span>
            </button>
          })}
        </div>)}
      </div>
    })}</div>
  </div>
}
