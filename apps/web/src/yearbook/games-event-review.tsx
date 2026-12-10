import { useEffect, useRef, useState } from 'react'
import type { CalendarEvent } from '../games/calendar-data'
import { EventCard } from '../games/calendar-event'
import { readCalendarExtra } from '../games/calendar-load'
import { calendarCopy } from '../games/calendar-messages'
import { Button } from '../main/ui/actions'
import { SectionHeader } from '../main/ui/editorial'
import { ErrorState } from '../main/ui/feedback'
import type { YearbookSelection } from './section-load'
import styles from './channel-yearbook.module.scss'
import layout from '../games/calendar.module.scss'

const pageSize = 8

export function GamesEventReview({ selection: { year, locale, mode } }: { selection: YearbookSelection }) {
  const copy = calendarCopy[locale]
  const target = useRef<HTMLDivElement>(null)
  const [request, setRequest] = useState(0)
  const [events, setEvents] = useState<CalendarEvent[]>()
  const [failed, setFailed] = useState(false)
  const [shown, setShown] = useState(pageSize)

  useEffect(() => {
    if (request || !target.current) return
    const observer = new IntersectionObserver(([entry]) => {
      if (!entry.isIntersecting) return
      observer.disconnect()
      setRequest(1)
    }, { rootMargin: '160px' })
    observer.observe(target.current)
    return () => observer.disconnect()
  }, [request])

  useEffect(() => {
    if (!request) return
    const controller = new AbortController()
    void readCalendarExtra({ data: { resource: 'review', locale, mode, year }, signal: controller.signal })
      .then(result => {
        if (!controller.signal.aborted && result.resource === 'review') setEvents(result.events)
      })
      .catch(() => { if (!controller.signal.aborted) setFailed(true) })
    return () => controller.abort()
  }, [request, year, locale, mode])

  if (!failed && !events?.length) return events ? null : <div ref={target} />
  return <section className={styles.section} aria-labelledby="annual-event-review">
    <SectionHeader id="annual-event-review" title={copy.review} />
    {failed ? <ErrorState title={copy.reviewError} action={<Button onClick={() => {
      setFailed(false)
      setRequest(value => value + 1)
    }}>{copy.retry}</Button>} /> : events && <>
      <p className={styles.note}>{copy.eventCount(new Intl.NumberFormat(locale).format(events.length))} · {copy.reviewScope}</p>
      <ul className={layout.cardGrid} role="list">
        {events.slice(0, shown).map(event => <li key={event.public_id}><EventCard event={event} scope={{ locale, mode }} review /></li>)}
      </ul>
      {events.length > shown && <Button variant="secondary" onClick={() => setShown(value => value + pageSize)}>{copy.loadMore}</Button>}
    </>}
  </section>
}
