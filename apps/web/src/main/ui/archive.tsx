import { useId, useState, type KeyboardEvent, type ReactNode } from 'react'
import { CaretDownIcon } from '@phosphor-icons/react/dist/ssr/CaretDown'
import type { Locale } from '../../locale-path'
import { Tag } from './data-display'
import type { CategoricalPalette } from './categorical-colors'
import styles from './archive.module.scss'

const calendarCopy = {
  en: { recorded: 'Recorded', unknown: 'Unknown', pending: 'Not yet included', monthDays: (n: number) => `${n} confirmed days` },
  zh: { recorded: '有确认记录', unknown: '无确认记录', pending: '尚未纳入记录', monthDays: (n: number) => `${n} 天有确认记录` },
}

export function CoverageCalendar({ year, months, locale, through }: { year: number; months: readonly number[]; locale: Locale; through?: string }) {
  const [selection, setSelection] = useState<{ month: number; day: number }>()
  const m = calendarCopy[locale]
  const format = (options: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat(locale, { ...options, timeZone: 'UTC' })
  const monthName = format({ month: 'short' })
  const dateName = format({ dateStyle: 'full' })
  const weekdays = format({ weekday: 'narrow' })
  const monthDate = (month: number, day = 1) => new Date(Date.UTC(year, month, day))
  const marks = Array.from({ length: 7 }, (_, i) => weekdays.format(new Date(Date.UTC(2024, 0, i + 1))))
  const cutoff = through ? Date.parse(through) : Infinity
  const state = (month: number, day: number) => monthDate(month, day).getTime() > cutoff
    ? 'pending' : months[month] & (1 << (day - 1)) ? 'recorded' : 'unknown'

  const navigate = (event: KeyboardEvent<HTMLButtonElement>, day: number, days: number) => {
    const moves: Record<string, number> = { ArrowLeft: day - 1, ArrowRight: day + 1, ArrowUp: day - 7, ArrowDown: day + 7, Home: 1, End: days }
    const next = moves[event.key]
    if (next === undefined) return
    event.preventDefault()
    event.currentTarget.parentElement?.querySelector<HTMLButtonElement>(`[data-day="${Math.min(days, Math.max(1, next))}"]`)?.focus()
  }

  return <div className={styles.calendar}>
    <div className={styles.months}>{months.map((_, month) => {
      const first = monthDate(month)
      const days = monthDate(month + 1, 0).getUTCDate()
      const start = (first.getUTCDay() + 6) % 7
      const name = monthName.format(first)
      const count = Array.from({ length: days }, (_, index) => state(month, index + 1)).filter(value => value === 'recorded').length
      return <div className={styles.month} role="group" aria-label={`${name}, ${m.monthDays(count)}`} key={month}>
        <div className={styles.monthHeading}><span>{name}</span><span aria-label={m.monthDays(count)}>{count}</span></div>
        <div className={styles.weekdays} aria-hidden>{marks.map((mark, index) => <span key={index}>{mark}</span>)}</div>
        <div className={styles.days}>
          {Array.from({ length: start }, (_, index) => <span aria-hidden key={`blank-${index}`} />)}
          {Array.from({ length: days }, (_, index) => {
            const day = index + 1
            const value = state(month, day)
            const chosen = selection?.month === month && selection.day === day
            return <button key={day} type="button" data-day={day} data-recorded={value === 'recorded' || undefined} data-pending={value === 'pending' || undefined}
              aria-label={`${dateName.format(monthDate(month, day))}, ${m[value]}`}
              aria-pressed={chosen} tabIndex={day === (selection?.month === month ? selection.day : 1) ? 0 : -1}
              onClick={() => setSelection({ month, day })} onKeyDown={event => navigate(event, day, days)}>
              <span aria-hidden>{day}</span>
            </button>
          })}
        </div>
      </div>
    })}</div>
    <div className={styles.calendarFooter}>
      <span><i data-recorded aria-hidden />{m.recorded}</span>
      <span><i aria-hidden />{m.unknown}</span>
      {through && <span><i data-pending aria-hidden />{m.pending}</span>}
      <output aria-live="polite">{selection && `${dateName.format(monthDate(selection.month, selection.day))} · ${m[state(selection.month, selection.day)]}`}</output>
    </div>
  </div>
}

export type TimelineEntry = {
  id: string; dateTime: string; date: string; title: string
  category?: { label: string; palette?: CategoricalPalette }
  summary?: ReactNode; evidence?: { label: string; content: ReactNode }
}

export function EvidenceToggle({ label, expanded, controls, onToggle }: {
  label: string; expanded: boolean; controls: string; onToggle: () => void
}) {
  return <button type="button" className={styles.evidenceToggle} aria-expanded={expanded}
    aria-controls={controls} onClick={onToggle}>
    <span>{label}</span><CaretDownIcon size={12} aria-hidden />
  </button>
}

function TimelineEvent({ entry }: { entry: TimelineEntry }) {
  const [expanded, setExpanded] = useState(false)
  const evidenceId = useId()
  return <li className={styles.event}>
    <time dateTime={entry.dateTime}>{entry.date}</time>
    <div className={styles.eventHeading}>
      {entry.category && <Tag palette={entry.category.palette}>{entry.category.label}</Tag>}
      <h4>{entry.title}</h4>
    </div>
    {entry.evidence && <div className={styles.eventToggle}>
      <EvidenceToggle label={entry.evidence.label} expanded={expanded} controls={evidenceId}
        onToggle={() => setExpanded(value => !value)} />
    </div>}
    {entry.summary && <div className={styles.eventSummary}>{entry.summary}</div>}
    {entry.evidence && <div id={evidenceId} className={styles.eventEvidence} hidden={!expanded}>
      {entry.evidence.content}
    </div>}
  </li>
}

export function Timeline({ entries }: { entries: readonly TimelineEntry[] }) {
  return <ol className={styles.timeline} role="list">
    {entries.map(entry => <TimelineEvent key={entry.id} entry={entry} />)}
  </ol>
}
