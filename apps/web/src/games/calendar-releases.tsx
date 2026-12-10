import { useEffect, useState } from 'react'
import { useHydrated } from '@tanstack/react-router'
import type { Locale, Region } from '../locale-path'
import { Button } from '../main/ui/actions'
import { SectionHeader } from '../main/ui/editorial'
import { EmptyState, ErrorState, Skeleton } from '../main/ui/feedback'
import { formatTimelineDate } from '../main/ui/timeline-date'
import type { CalendarGame, CalendarScope, CalendarTBA } from './calendar-data'
import { readCalendarExtra } from './calendar-load'
import { calendarCopy } from './calendar-messages'
import { GameCard } from './game-card'
import styles from './calendar.module.scss'

export function gamePhase(game: CalendarGame, locale: Locale) {
  const m = calendarCopy[locale]
  const phase = game.phase === 'upcoming_tba' ? m.tba : m[game.phase]
  return game.early_access && game.phase !== 'early_access' ? `${phase} · ${m.early_access}` : phase
}

export function CalendarGameCard({ game, locale, region, includeDate = false }: {
  game: CalendarGame; locale: Locale; region: Region; includeDate?: boolean
}) {
  const date = game.chronology
  return <GameCard shape="yearbook" game={{ ...game, localizations: [game.text] }} locale={locale} region={region}
    value={<>{includeDate && date && <>{formatTimelineDate(date.window_start, locale, date.precision)} · </>}{gamePhase(game, locale)}</>} />
}

export function CalendarTBASection({ scope: { locale, mode }, region }: { scope: CalendarScope; region: Region }) {
  const m = calendarCopy[locale]
  const hydrated = useHydrated()
  const [request, setRequest] = useState<{ after?: string }>()
  const [data, setData] = useState<CalendarTBA>()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState(false)
  useEffect(() => {
    if (!request) return
    const controller = new AbortController()
    setError(false)
    setBusy(true)
    void readCalendarExtra({ data: { resource: 'tba', locale, mode, after: request.after }, signal: controller.signal })
      .then(result => {
        if (!controller.signal.aborted && result.resource === 'tba') {
          setData(previous => ({ ...result.page, items: [...(previous?.items ?? []), ...result.page.items] }))
        }
      })
      .catch(() => { if (!controller.signal.aborted) setError(true) })
      .finally(() => { if (!controller.signal.aborted) setBusy(false) })
    return () => controller.abort()
  }, [request, locale, mode])

  return <section className={styles.secondarySection} aria-labelledby="calendar-tba">
    <SectionHeader id="calendar-tba" title={m.tba} />
    {data && (data.items.length ? <ul className={styles.cardGrid} role="list">
      {data.items.map(game => <li key={game.public_id}><CalendarGameCard game={game} locale={locale} region={region} /></li>)}
    </ul> : <EmptyState title={m.noTba} heading="p" />)}
    {error ? <ErrorState title={m.unavailable} action={<Button onClick={() => setRequest({ ...request })}>{m.retry}</Button>} />
      : !request ? <Button variant="secondary" disabled={!hydrated} onClick={() => setRequest({})}>{m.load}</Button>
      : !data ? <div aria-busy="true" aria-label={m.loading}><Skeleton className={styles.detailSkeleton} /></div>
      : data.next && <Button variant="secondary" loading={busy} onClick={() => setRequest({ after: data.next })}>{m.loadMore}</Button>}
  </section>
}
