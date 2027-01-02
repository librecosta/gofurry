import { CaretLeftIcon } from '@phosphor-icons/react/dist/ssr/CaretLeft'
import { CaretRightIcon } from '@phosphor-icons/react/dist/ssr/CaretRight'
import { useHydrated, useRouter } from '@tanstack/react-router'
import { useState } from 'react'
import { entityPath } from '../catalog/public-path'
import type { Locale } from '../locale-path'
import { Button, IconButton, InternalLink } from '../main/ui/actions'
import { SegmentedControl } from '../main/ui/choices'
import { SectionHeader } from '../main/ui/editorial'
import { EmptyState, ErrorState, Skeleton } from '../main/ui/feedback'
import { MediaFrame } from '../main/ui/media-frame'
import { formatTimelineDate } from '../main/ui/timeline-date'
import { addMonths, calendarDay, calendarKinds, calendarPreviewLimits, calendarViews, dayDate, overlaps, rangeSearch, viewOf,
  type CalendarKind, type CalendarReport, type CalendarScope, type CalendarSearch, type CalendarView } from './calendar-data'
import { mediaURL } from './data'
import { EventCover, EventTrigger, eventDates } from './calendar-event'
import type { CalendarPageData } from './calendar-load'
import { calendarCopy } from './calendar-messages'
import { CalendarMonth } from './calendar-month'
import { CalendarGameCard, CalendarTBASection, gamePhase } from './calendar-releases'
import styles from './calendar.module.scss'

const rangeMonths = { month: 1, quarter: 3, year: 12 }

export function CalendarPage({ page, navigate }: { page: CalendarPageData; navigate: (search: CalendarSearch) => void }) {
  const router = useRouter()
  const hydrated = useHydrated()
  const m = calendarCopy[page.locale]
  return <article className={styles.calendar}>
    <h1>{m.title}</h1>
    {page.state === 'ready'
      ? <CalendarContent key={`${page.locale}/${page.mode}`} page={page} navigate={navigate} />
      : <ErrorState title={m.unavailable} action={<Button disabled={!hydrated} onClick={() => void router.invalidate()}>{m.retry}</Button>} />}
  </article>
}

export function CalendarPending({ locale }: { locale: Locale }) {
  return <article className={styles.calendar} aria-busy="true">
    <h1>{calendarCopy[locale].title}</h1>
    <Skeleton className={styles.calendarSkeleton} />
  </article>
}

function CalendarContent({ page: { report, search, locale, mode }, navigate }: {
  page: Extract<CalendarPageData, { state: 'ready' }>; navigate: (search: CalendarSearch) => void
}) {
  const m = calendarCopy[locale]
  const hydrated = useHydrated()
  const today = calendarDay(report.as_of)
  const view = viewOf(search)
  const kind = search.kind ?? 'all'
  const [chosen, setChosen] = useState<string>()
  const inRange = (day: string) => day >= report.from && day < report.until
  const selected = chosen && inRange(chosen) ? chosen : inRange(today) ? today : report.from
  const scope = { locale, mode }
  const total = report.dated_games.length + report.windowed_games.length + report.events.length
  const number = new Intl.NumberFormat(locale).format
  const range = formatTimelineDate(report.from, locale, view)
  const previous = addMonths(report.from, -rangeMonths[view])
  const next = addMonths(report.from, rangeMonths[view])
  const openMonth = (day: string) => navigate(rangeSearch(day, 'month', kind))

  function selectDay(day: string) {
    if (day < '0001-01-01' || day >= '9999-01-01') return
    setChosen(day)
    if (!inRange(day)) openMonth(day)
  }

  return <>
    <div className={styles.toolbar}>
      <SegmentedControl label={m.range} choices={calendarViews.map(value => ({ value, label: m[value] }))} value={view} disabled={!hydrated}
        onChange={value => { if (value !== view) navigate(rangeSearch(selected, value, kind)) }} />
      <SegmentedControl label={m.kind} choices={calendarKinds.map(value => ({ value, label: m[value] }))} value={kind} disabled={!hydrated}
        onChange={value => { if (value !== kind) navigate({ ...search, kind: value === 'all' ? undefined : value }) }} />
    </div>
    <section className={styles.schedule} aria-labelledby="calendar-period">
      <div className={styles.period}>
        <div className={styles.periodTitle}>
          <SectionHeader id="calendar-period" title={range} />
          <span className={styles.metadata}>{m.count(number(total))}</span>
        </div>
        <div className={styles.periodActions}>
          <IconButton aria-label={m.previous} disabled={!hydrated || previous < '0001-01-01'}
            onClick={() => navigate(rangeSearch(previous, view, kind))}><CaretLeftIcon /></IconButton>
          <Button size="compact" variant="secondary" disabled={!hydrated} onClick={() => {
            setChosen(today)
            if (!inRange(today)) navigate(view === 'month' && kind === 'all' ? {} : rangeSearch(today, view, kind))
          }}>{m.today}</Button>
          <IconButton aria-label={m.next} disabled={!hydrated || next >= '9999-01-01'}
            onClick={() => navigate(rangeSearch(next, view, kind))}><CaretRightIcon /></IconButton>
        </div>
      </div>
      {view === 'month'
        ? <CalendarMonth key={`${report.from}/${kind}`} {...{ report, selected, today, scope, kind }} onSelect={selectDay} />
        : <CalendarPeriods key={`${report.from}/${view}/${kind}`} {...{ report, view, scope, kind, openMonth }} />}
    </section>
    {report.windowed_games.length > 0 && <section className={styles.secondarySection} aria-labelledby="calendar-windowed">
      <SectionHeader id="calendar-windowed" title={m.windowed} />
      <ul className={styles.cardGrid} role="list">
        {report.windowed_games.map(game => <li key={game.public_id}><CalendarGameCard game={game} locale={locale} /></li>)}
      </ul>
    </section>}
    {kind !== 'events' && <CalendarTBASection scope={scope} />}
  </>
}

function CalendarPeriods({ report, view, scope, kind, openMonth }: {
  report: CalendarReport; view: Exclude<CalendarView, 'month'>; scope: CalendarScope; kind: CalendarKind; openMonth: (day: string) => void
}) {
  const { locale } = scope
  const m = calendarCopy[locale]
  const hydrated = useHydrated()
  const number = new Intl.NumberFormat(locale).format
  const monthFormat = new Intl.DateTimeFormat(locale, { timeZone: 'UTC', month: 'long' })
  const date = new Intl.DateTimeFormat(locale, { timeZone: 'UTC', month: 'short', day: 'numeric' })
  const limit = calendarPreviewLimits[view]
  return <div className={styles.periodGrid} data-view={view}>
    {Array.from({ length: rangeMonths[view] }, (_, index) => {
      const from = addMonths(report.from, index)
      const until = addMonths(from, 1)
      const games = report.dated_games.filter(game => game.day >= from && game.day < until)
      const events = report.events.filter(event => overlaps(event, from, until))
      const items = [...games.map(game => ({ day: game.day, game })),
        ...events.map(event => ({ day: event.start_date < from ? from : event.start_date, event }))]
        .sort((a, b) => a.day.localeCompare(b.day))
      const label = monthFormat.format(dayDate(from))
      return <section key={from} className={styles.periodMonth} aria-label={label}>
        <h3>{label}</h3>
        <p className={styles.metadata}>{[
          kind !== 'events' && m.gameCount(number(games.length)),
          kind !== 'games' && m.eventCount(number(events.length)),
        ].filter(Boolean).join(' · ')}</p>
        {items.length ? <ul className={styles.periodItems} role="list">
          {items.slice(0, limit).map(item => 'game' in item
            ? <li key={`game/${item.game.public_id}`}>
              <InternalLink to={entityPath('games', item.game.public_id, item.game.slug, locale)} preload={false} className={styles.periodGame}>
                <span className={styles.periodCopy}>
                  <time className={styles.metadata} dateTime={item.day}>{date.format(dayDate(item.day))}</time>
                  <span lang={item.game.text.locale} title={item.game.text.name}>{item.game.text.name}</span>
                  <span className={styles.metadata}>{gamePhase(item.game, locale)}</span>
                </span>
                <MediaFrame ratio="game" src={mediaURL(item.game.cover?.thumbnail_url) ?? mediaURL(item.game.cover?.full_url)}
                  alt="" loading="lazy" emptyLabel={m.missingCover} errorLabel={m.missingCover} />
              </InternalLink>
            </li> : <li key={`event/${item.event.public_id}`}>
              <EventTrigger event={item.event} scope={scope} presentation="row">
                <span className={styles.periodCopy}>
                  <span lang={item.event.text.locale}>{item.event.text.name}</span>
                  <span className={styles.metadata}>{eventDates(item.event, locale)}
                    {item.event.cancelled && ` · ${m.cancelled}`}</span>
                </span>
                {mediaURL(item.event.cover_url) && <EventCover event={item.event} locale={locale} />}
              </EventTrigger>
            </li>)}
        </ul> : <EmptyState title={m.noPeriod} heading="p" />}
        <Button size="compact" variant="ghost" disabled={!hydrated} onClick={() => openMonth(from)}>
          {m.openMonth}{items.length > limit && ` · ${m.more(number(items.length - limit))}`}
        </Button>
      </section>
    })}
  </div>
}
