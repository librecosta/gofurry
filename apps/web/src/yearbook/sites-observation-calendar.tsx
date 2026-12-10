import { useEffect, useMemo, useRef, useState, type CSSProperties, type KeyboardEvent } from 'react'
import type { Locale } from '../locale-path'
import type { SitesYearbook } from './channel-data'
import { sitesYearbookCopy } from './sites-messages'
import styles from './sites-yearbook.module.scss'

const dayMs = 86_400_000
const levels = ['zero', '1', '2', '3', '4']

export function SitesObservationCalendar({ year, locale, coverage }: {
  year: number; locale: Locale; coverage: SitesYearbook['coverage']['days']
}) {
  const m = sitesYearbookCopy[locale]
  const { days, weeks, month, weekday } = useMemo(() => {
    const month = new Intl.DateTimeFormat(locale, { month: 'short', timeZone: 'UTC' })
    const weekday = new Intl.DateTimeFormat(locale, { weekday: 'short', timeZone: 'UTC' })
    const date = new Intl.DateTimeFormat(locale, { weekday: 'short', year: 'numeric', month: 'short', day: 'numeric', timeZone: 'UTC' })
    const number = new Intl.NumberFormat(locale)
    const counts = new Map(coverage.map(item => [item.day, item.sites]))
    const maximum = Math.max(1, ...counts.values())
    const first = new Date(String(year).padStart(4, '0') + '-01-01T00:00:00Z')
    const end = new Date(first)
    end.setUTCFullYear(year + 1)
    const offset = (first.getUTCDay() + 6) % 7
    const length = (end.getTime() - first.getTime()) / dayMs
    const weeks = Math.ceil((length + offset) / 7)
    const days = Array.from({ length }, (_, index) => {
      const day = new Date(first.getTime() + index * dayMs)
      const iso = day.toISOString().slice(0, 10)
      const count = counts.get(iso)
      const intensity = count === undefined ? 'future' : count === 0 ? 'zero' : String(Math.ceil(4 * count / maximum))
      const label = date.format(day) + ' · ' + (count === undefined ? m.future : m.count(number.format(count)))
      return { day, iso, count, intensity, label, column: Math.floor((offset + index) / 7) + 2, row: (offset + index) % 7 + 2 }
    })
    return { days, weeks, month, weekday }
  }, [year, locale, coverage, m])
  const [active, setActive] = useState(0)
  const [focus, setFocus] = useState<number>()
  const [hover, setHover] = useState<number>()
  const [position, setPosition] = useState<{ left: number; top: number }>()
  const anchor = useRef<HTMLDivElement>(null)
  const scroll = useRef<HTMLDivElement>(null)
  const target = hover ?? focus

  function dayButton(index: number) {
    return anchor.current?.querySelector<HTMLButtonElement>('[data-day-index="' + index + '"]')
  }

  useEffect(() => {
    if (target === undefined) return
    const cell = dayButton(target)
    const frame = anchor.current
    const viewport = scroll.current
    if (!cell || !frame || !viewport) return
    const place = () => {
      const bounds = frame.getBoundingClientRect()
      const button = cell.getBoundingClientRect()
      const left = button.left + button.width / 2 - bounds.left
      setPosition(left < 0 || left > bounds.width ? undefined : { left, top: button.bottom - bounds.top })
    }
    place()
    viewport.addEventListener('scroll', place, { passive: true })
    window.addEventListener('resize', place)
    return () => {
      viewport.removeEventListener('scroll', place)
      window.removeEventListener('resize', place)
    }
  }, [target])

  function navigate(event: KeyboardEvent<HTMLButtonElement>, index: number) {
    const step = { ArrowLeft: -7, ArrowRight: 7, ArrowUp: -1, ArrowDown: 1 }[event.key]
    if (step === undefined && event.key !== 'Home' && event.key !== 'End') return
    event.preventDefault()
    setHover(undefined)
    const next = Math.max(0, Math.min(days.length - 1, event.key === 'Home' ? 0 : event.key === 'End' ? days.length - 1 : index + (step ?? 0)))
    dayButton(next)?.focus()
  }

  return <div className={styles.calendar} role="group" aria-label={m.calendar}>
    <div className={styles.map} ref={anchor}>
      <div className={styles.mapScroll} ref={scroll}>
        <div className={styles.mapGrid} style={{ '--weeks': weeks } as CSSProperties}>
          {days.filter(item => item.day.getUTCDate() === 1).map(item =>
            <span key={item.iso} className={styles.axis} style={{ gridColumn: item.column, gridRow: 1 }} aria-hidden="true">{month.format(item.day)}</span>)}
          {Array.from({ length: 7 }, (_, day) => <span key={day} className={styles.weekday}
            style={{ gridColumn: 1, gridRow: day + 2 }} aria-hidden="true">
            {[0, 2, 4].includes(day) && weekday.format(Date.UTC(2024, 0, day + 1))}
          </span>)}
          {days.map(({ iso, count, intensity, label, column, row }, index) =>
            <button key={iso} type="button" className={styles.day} tabIndex={active === index ? 0 : -1}
              style={{ gridColumn: column, gridRow: row }} aria-label={label}
              data-day-index={index} data-date={iso} data-intensity={intensity} data-sites={count}
              onPointerEnter={() => setHover(index)} onPointerLeave={() => setHover(undefined)}
              onFocus={() => { setActive(index); setFocus(index) }} onBlur={() => setFocus(undefined)}
              onKeyDown={event => navigate(event, index)} />)}
        </div>
      </div>
      {target !== undefined && position && <div className={styles.tooltip} aria-hidden="true"
        style={{ '--tooltip-x': position.left + 'px', insetBlockStart: position.top } as CSSProperties}>{days[target].label}</div>}
    </div>
    <div className={styles.legend}>
      <span>{m.fewer}</span>
      {levels.map(level => <span key={level} className={styles.day} data-intensity={level} aria-hidden="true" />)}
      <span>{m.more}</span>
      <span className={styles.futureKey}><span className={styles.day} data-intensity="future" aria-hidden="true" />{m.future}</span>
    </div>
  </div>
}
