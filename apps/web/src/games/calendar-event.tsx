import { CalendarDotsIcon } from '@phosphor-icons/react/dist/ssr/CalendarDots'
import { GlobeIcon } from '@phosphor-icons/react/dist/ssr/Globe'
import { MapPinIcon } from '@phosphor-icons/react/dist/ssr/MapPin'
import { UsersIcon } from '@phosphor-icons/react/dist/ssr/Users'
import { useHydrated } from '@tanstack/react-router'
import { useEffect, useState, type CSSProperties, type ReactNode } from 'react'
import type { Locale } from '../locale-path'
import { Button, ButtonLink } from '../main/ui/actions'
import { Status, Tag } from '../main/ui/data-display'
import { Sheet } from '../main/ui/dialogs'
import { ErrorState, Skeleton } from '../main/ui/feedback'
import { MediaFrame } from '../main/ui/media-frame'
import { addDays, dayDate, type CalendarEvent, type CalendarScope } from './calendar-data'
import { readCalendarExtra } from './calendar-load'
import { calendarCopy } from './calendar-messages'
import { mediaURL } from './data'
import styles from './calendar.module.scss'

export const eventPalette = { game_jam: 'violet', festival: 'amber', community: 'teal' } as const

function formatEventRange(format: Intl.DateTimeFormat, start: Date, end: Date) {
  // Node and Chromium can use different ICU spaces for the same range.
  return format.formatRange(start, end).replace(/[\u00a0\u2009\u202f]/g, ' ')
}

export function eventDates(event: CalendarEvent, locale: Locale, localTime = false) {
  if (localTime && event.start_at && event.end_at) {
    const format = new Intl.DateTimeFormat(locale, {
      timeZone: event.time_zone, year: 'numeric', month: 'short', day: 'numeric',
      hour: 'numeric', minute: '2-digit',
    })
    return `${formatEventRange(format, new Date(event.start_at), new Date(event.end_at))} (${event.time_zone})`
  }
  const format = new Intl.DateTimeFormat(locale, {
    timeZone: 'UTC', ...(localTime ? { year: 'numeric' } : {}), month: 'short', day: 'numeric',
  })
  return formatEventRange(format, dayDate(event.start_date), dayDate(addDays(event.end_date, -1)))
}

function eventStatus(event: CalendarEvent, locale: Locale) {
  const copy = calendarCopy[locale]
  return event.cancelled ? copy.cancelled : event.time_status === 'upcoming' ? copy.upcomingEvent : copy[event.time_status]
}

export function EventCover({ event, locale }: { event: CalendarEvent; locale: Locale }) {
  const image = mediaURL(event.cover_url)
  return image
    ? <MediaFrame ratio="game" src={image} loading="lazy" alt="" emptyLabel={calendarCopy[locale].missingCover}
      errorLabel={calendarCopy[locale].missingCover} />
    : <span className={styles.eventPlaceholder} data-palette={eventPalette[event.category]} aria-hidden="true">
      <CalendarDotsIcon size={24} />
    </span>
}

export function EventTrigger({ event, scope, presentation, children, style }: {
  event: CalendarEvent; scope: CalendarScope; presentation: 'bar' | 'row' | 'card'
  children: ReactNode; style?: CSSProperties
}) {
  const copy = calendarCopy[scope.locale]
  const hydrated = useHydrated()
  return <Sheet title={event.text.name} closeLabel={copy.close} trigger={
    <button type="button" disabled={!hydrated} className={styles.eventTrigger} data-presentation={presentation}
      data-palette={eventPalette[event.category]} data-cancelled={event.cancelled || undefined} style={style}>
      {children}
    </button>
  }>
    <EventDetail id={event.public_id} scope={scope} />
  </Sheet>
}

function EventDetail({ id, scope: { locale, mode } }: { id: string; scope: CalendarScope }) {
  const copy = calendarCopy[locale]
  const [attempt, setAttempt] = useState(0)
  const [event, setEvent] = useState<CalendarEvent | null>()
  const [failed, setFailed] = useState(false)
  useEffect(() => {
    const controller = new AbortController()
    void readCalendarExtra({ data: { resource: 'event', id, locale, mode }, signal: controller.signal })
      .then(result => {
        if (!controller.signal.aborted && result.resource === 'event') setEvent(result.event)
      })
      .catch(() => { if (!controller.signal.aborted) setFailed(true) })
    return () => controller.abort()
  }, [id, locale, mode, attempt])

  if (failed) return <ErrorState title={copy.eventError} action={<Button onClick={() => {
    setFailed(false)
    setAttempt(value => value + 1)
  }}>{copy.retry}</Button>} />
  if (event === null) return <ErrorState title={copy.missingEvent} />
  if (!event) return <div aria-busy="true" aria-label={copy.loading}><Skeleton className={styles.detailSkeleton} /></div>
  const description = event.text.description ?? event.text.summary
  return <div className={styles.eventDetail}>
    <EventCover event={event} locale={locale} />
    <div className={styles.eventFlags}>
      <Tag palette={eventPalette[event.category]}>{copy[event.category]}</Tag>
      <Status tone={event.cancelled ? 'danger' : event.time_status === 'ongoing' ? 'success' : 'neutral'}>
        {eventStatus(event, locale)}
      </Status>
    </div>
    <ul className={styles.eventFacts}>
      <li><CalendarDotsIcon aria-hidden="true" /><span>{eventDates(event, locale, true)}</span></li>
      {event.organizer && <li><UsersIcon aria-hidden="true" /><span>{copy.organizer} · {event.organizer}</span></li>}
      <li><GlobeIcon aria-hidden="true" /><span>{copy[event.format]}</span></li>
      {event.location && <li><MapPinIcon aria-hidden="true" /><span>{copy.location} · {event.location}</span></li>}
    </ul>
    {description && <p className={styles.eventDescription} lang={event.text.locale}>{description}</p>}
    {event.official_url && <ButtonLink href={event.official_url} target="_blank" referrerPolicy="strict-origin">{copy.official}</ButtonLink>}
  </div>
}

export function EventCard({ event, scope, review = false }: { event: CalendarEvent; scope: CalendarScope; review?: boolean }) {
  const copy = calendarCopy[scope.locale]
  return <EventTrigger event={event} scope={scope} presentation="card">
    <EventCover event={event} locale={scope.locale} />
    <strong lang={event.text.locale}>{event.text.name}</strong>
    <span className={styles.metadata}>{eventDates(event, scope.locale)} · {copy[event.category]}
      {event.cancelled && <> · <span className={styles.cancelled}>{copy.cancelled}</span></>}
    </span>
    {review && event.organizer && <span className={styles.metadata}>{event.organizer}</span>}
  </EventTrigger>
}
