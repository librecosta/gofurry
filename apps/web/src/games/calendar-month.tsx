import { CalendarDotsIcon } from '@phosphor-icons/react/dist/ssr/CalendarDots'
import { GameControllerIcon } from '@phosphor-icons/react/dist/ssr/GameController'
import { XCircleIcon } from '@phosphor-icons/react/dist/ssr/XCircle'
import { useHydrated } from '@tanstack/react-router'
import { useMemo, useRef, type KeyboardEvent } from 'react'
import type { Region } from '../locale-path'
import { EmptyState } from '../main/ui/feedback'
import { MediaFrame } from '../main/ui/media-frame'
import { SectionHeader } from '../main/ui/editorial'
import { addDays, dayDate, monthWeeks, weekEventSegments, type CalendarKind, type CalendarReport, type CalendarScope } from './calendar-data'
import { EventCard, eventDates, EventTrigger } from './calendar-event'
import { calendarCopy } from './calendar-messages'
import { CalendarGameCard, gamePhase } from './calendar-releases'
import { mediaURL } from './data'
import styles from './calendar.module.scss'

export function CalendarMonth({ report, selected, today, scope, region, kind, onSelect }: {
  report: CalendarReport; selected: string; today: string; scope: CalendarScope; region: Region; kind: CalendarKind; onSelect: (day: string) => void
}) {
  const { locale } = scope
  const m = calendarCopy[locale]
  const hydrated = useHydrated()
  const dateFormat = new Intl.DateTimeFormat(locale, { timeZone: 'UTC', dateStyle: 'full' })
  const dayHeading = new Intl.DateTimeFormat(locale, { timeZone: 'UTC', month: 'long', day: 'numeric' })
  const number = new Intl.NumberFormat(locale).format
  const grid = useRef<HTMLDivElement>(null)
  const { weeks, releases, eventsByDay } = useMemo(() => {
    const releases = new Map<string, CalendarReport['dated_games']>()
    const eventsByDay = new Map<string, CalendarReport['events']>()
    for (const game of report.dated_games) {
      const items = releases.get(game.day)
      if (items) items.push(game)
      else releases.set(game.day, [game])
    }
    for (const event of report.events) {
      const first = event.start_date < report.from ? report.from : event.start_date
      const until = event.end_date > report.until ? report.until : event.end_date
      for (let day = first; day < until; day = addDays(day, 1)) {
        const items = eventsByDay.get(day)
        if (items) items.push(event)
        else eventsByDay.set(day, [event])
      }
    }
    const weeks = monthWeeks(report.from, report.until).map(days => ({
      days,
      segments: weekEventSegments(report.events, days, report.from, report.until).filter(item => item.lane < 2),
    }))
    return { weeks, releases, eventsByDay }
  }, [report])
  const selectedGames = releases.get(selected) ?? []
  const selectedEvents = eventsByDay.get(selected) ?? []

  function handleDayKey(event: KeyboardEvent<HTMLButtonElement>, day: string) {
    const shifts: Record<string, number> = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -7, ArrowDown: 7,
      Home: -((dayDate(day).getUTCDay() + 6) % 7), End: 6 - (dayDate(day).getUTCDay() + 6) % 7 }
    const shift = shifts[event.key]
    if (shift === undefined) return
    event.preventDefault()
    const target = addDays(day, shift)
    if (target >= report.from && target < report.until) {
      onSelect(target)
      grid.current?.querySelector<HTMLButtonElement>(`[data-date="${target}"]`)?.focus()
    }
  }

  return <div className={styles.monthLayout}>
    <div className={styles.monthGrid} ref={grid}>
      <div className={styles.weekdays} aria-hidden="true">{m.weekdays.map(day => <span key={day}>{day}</span>)}</div>
      {weeks.map(({ days: week, segments }) => {
        return <div key={week[0]} className={styles.week}>
          <div className={styles.days}>
            {week.map(day => {
              const outside = day < report.from || day >= report.until
              const games = releases.get(day) ?? []
              const events = eventsByDay.get(day) ?? []
              const lead = games[0]
              const cover = mediaURL(lead?.cover?.thumbnail_url) ?? mediaURL(lead?.cover?.full_url)
              const counts = [games.length && m.gameCount(number(games.length)), events.length && m.eventCount(number(events.length))].filter(Boolean)
              return <button type="button" key={day} data-date={day} data-outside={outside || undefined}
                aria-label={[dateFormat.format(dayDate(day)), ...counts].join(' · ')}
                aria-current={day === today ? 'date' : undefined} aria-pressed={day === selected}
                disabled={!hydrated} tabIndex={day === selected ? 0 : -1} className={styles.day}
                onKeyDown={event => handleDayKey(event, day)} onClick={() => onSelect(day)}>
                <span className={styles.dayTop}><time dateTime={day}>{Number(day.slice(-2))}</time>
                  {day === today && <span className={styles.todayMark} aria-hidden="true" />}
                  {games.length + events.length > 1 && <span className={styles.dayCount}>{number(games.length + events.length)}</span>}
                </span>
                {lead && <span className={styles.dayPreview}>
                  {cover
                    ? <MediaFrame ratio="game" src={cover} alt="" loading="lazy" errorLabel={m.missingCover} />
                    : <span className={styles.gamePlaceholder}><GameControllerIcon size={16} aria-hidden="true" /></span>}
                  <span lang={lead.text.locale}>{lead.text.name}</span>
                  {games.length > 1 ? <span className={styles.metadata}>{m.more(number(games.length - 1))}</span>
                    : (lead.early_access || lead.phase === 'upcoming_overdue') && <span className={styles.metadata}>{gamePhase(lead, locale)}</span>}
                </span>}
                <span className={styles.dayMarks} aria-hidden="true">
                  {games.length > 0 && <span data-mark="game" />}
                  {events.length > 0 && <span data-mark={events.every(event => event.cancelled) ? 'cancelled' : 'event'} />}
                </span>
              </button>
            })}
          </div>
          {segments.length > 0 && <div className={styles.eventTracks}>
            {segments.map(({ event, lane, startColumn, endColumn }) => <EventTrigger key={event.public_id} event={event}
              scope={scope} presentation="bar" style={{ gridColumn: `${startColumn} / ${endColumn}`, gridRow: lane + 1 }}>
              {event.cancelled ? <XCircleIcon size={14} aria-hidden="true" /> : <CalendarDotsIcon size={14} aria-hidden="true" />}
              <span className={styles.eventBarName} lang={event.text.locale}>{event.text.name}
                {event.cancelled && ` · ${m.cancelled}`}</span>
              {endColumn - startColumn >= 4 && <span className={styles.eventBarDate}>{eventDates(event, locale)}</span>}
            </EventTrigger>)}
          </div>}
        </div>
      })}
      {report.dated_games.length + report.events.length > 0 && <div className={styles.legend}>
        {kind !== 'events' && <span><i data-mark="game" aria-hidden="true" />{m.games}</span>}
        {kind !== 'games' && <span><i data-mark="event" aria-hidden="true" />{m.events}</span>}
      </div>}
    </div>
    <section className={styles.selectedDay} aria-labelledby="selected-calendar-day">
      <SectionHeader id="selected-calendar-day" title={dayHeading.format(dayDate(selected))} variant="compact" as="h3" />
      {selectedGames.length || selectedEvents.length ? <ul className={styles.dayList} key={selected} role="list"
        data-dense={selectedGames.length + selectedEvents.length > 3 || undefined}>
        {selectedEvents.map(event => <li key={event.public_id}><EventCard event={event} scope={scope} /></li>)}
        {selectedGames.map(game => <li key={game.public_id}><CalendarGameCard game={game} locale={locale} region={region} /></li>)}
      </ul> : <EmptyState title={m.noDay} heading="p" />}
    </section>
  </div>
}
