import { lazy, Suspense, useState } from 'react'
import { entityPath } from '../catalog/public-path'
import { displayCopy, stores, systems, type GameTimeline } from '../games/data'
import { GameCard } from '../games/game-card'
import { text } from '../games/messages'
import { money, utcDate } from '../games/profile-data'
import type { Locale, Region } from '../locale-path'
import { InternalLink } from '../main/ui/actions'
import { SectionHeader } from '../main/ui/editorial'
import { EmptyState, Skeleton } from '../main/ui/feedback'
import { SelectField } from '../main/ui/picker-fields'
import { formatTimelineDate } from '../main/ui/timeline-date'
import { changeCategories, type ChangeCategory, type Players, type Rank, type YearbookChange } from './games-data'
import type { YearbookSelection } from './section-load'
import { changeLabels, gamesYearbookCopy } from './games-messages'
import { YearbookSectionData } from './section-data'
import base from './channel-yearbook.module.scss'
import styles from './games-yearbook.module.scss'

const Trend = lazy(() => import('../main/ui/time-series-chart').then(module => ({ default: module.TimeSeriesChart })))

export function GamesYearbookSections({ selection, region }: { selection: YearbookSelection; region: Region }) {
  const { locale } = selection
  const m = gamesYearbookCopy[locale]
  const [category, setCategory] = useState<ChangeCategory | ''>('')
  const format = new Intl.NumberFormat(locale, { maximumFractionDigits: 2 }).format
  const empty = <EmptyState title={m.empty} />
  const gamePath = (game: Pick<Rank, 'public_id' | 'slug'>) => entityPath('games', game.public_id, game.slug, locale, region)
  const gameCopy = (game: Pick<Rank, 'localizations'>) => displayCopy(game, locale)
  const gameLink = (game: Omit<Rank, 'value'>) => {
    const copy = gameCopy(game)
    return <InternalLink to={gamePath(game)} preload={false} lang={copy?.locale}>{copy?.name}</InternalLink>
  }
  const figures = (values: [string, number][]) => <dl className={base.figures}>{values.map(([label, value]) => <div key={label}>
    <dt>{label}</dt><dd>{format(value)}</dd>
  </div>)}</dl>
  const rankings = (title: string, entries: (Rank & { samples?: number; days?: number })[]) => <div>
    <SectionHeader as="h3" variant="compact" title={title} />
    <ol className={styles.ranking}>{entries.map(item => <li key={item.public_id}>
      <div>{gameLink(item)}
        {item.samples !== undefined && item.days !== undefined && <p className={base.note}>
          {m.samples} {format(item.samples)} · {m.days} {format(item.days)}
        </p>}
      </div>
      <strong>{format(item.value)}</strong>
    </li>)}</ol>
  </div>

  return <>
    {(['releases', 'discoveries'] as const).map(kind => <section key={kind} aria-labelledby={'annual-' + kind}>
      <SectionHeader id={'annual-' + kind} title={m[kind]} description={kind === 'releases' ? m.releasesNote : m.discoveriesNote} />
      <YearbookSectionData channel="games" selection={selection} section={kind} title={m[kind]}>{(page, pages) => page.items.length ? <>
        <div className={styles.cards}>{page.items.map(game => {
          const timeline: GameTimeline | null = game.release_window && { phase: 'released', chronology: { source: 'release', ...game.release_window } }
          return timeline ? <GameCard key={game.public_id} shape="timeline" game={{ ...game, timeline }} locale={locale} region={region} />
            : <GameCard key={game.public_id} game={game} locale={locale} region={region} presentation="added" />
        })}</div>
        {pages}
      </> : empty}</YearbookSectionData>
    </section>)}
    <section aria-labelledby="annual-landscape">
      <SectionHeader id="annual-landscape" title={m.landscape} description={m.landscapeNote} />
      <YearbookSectionData channel="games" selection={selection} section="landscape" title={m.landscape}>{data => data.games ? <div className={styles.columns}>
        {(['genres', 'platforms', 'channels'] as const).map(dimension => {
          const { known, items } = data.dimensions[dimension]
          const labels: readonly string[] = dimension === 'platforms' ? systems : stores
          return <div key={dimension}>
            <SectionHeader as="h3" variant="compact" title={m[dimension]} />
            <dl className={styles.distribution}>{[...items, ...(known < data.games ? [{ code: '', name: m.unknown, games: data.games - known }] : [])].map(item => {
              const label = item.name ?? (labels.includes(item.code) ? text[locale][item.code as typeof systems[number] | typeof stores[number]] : item.code)
              return <div key={item.code}>
                <dt>{label}</dt><dd>{format(item.games)} / {format(data.games)} · {format(100 * item.games / data.games)}%
                  <meter aria-label={label} min={0} max={data.games} value={item.games} />
                </dd>
              </div>
            })}</dl>
          </div>
        })}
      </div> : empty}</YearbookSectionData>
    </section>
    <section aria-labelledby="annual-players">
      <SectionHeader id="annual-players" title={m.players} description={m.playersNote} />
      <YearbookSectionData channel="games" selection={selection} section="players" title={m.players}>{data => data.games ? <>
        {figures([[m.playerGames, data.games], [m.samples, data.samples], [m.days, data.days]])}
        <PlayerTrend data={data} selection={selection} />
        <div className={styles.columns}>{rankings(m.peak, data.peak)}{rankings(m.average, data.average)}</div>
      </> : empty}</YearbookSectionData>
    </section>
    <section aria-labelledby="annual-changes">
      <SectionHeader id="annual-changes" title={m.changes} description={m.changesNote} />
      <SelectField label={m.category} size="compact" value={category || 'all'}
        options={[{ value: 'all', label: m.all }, ...changeCategories.map(value => ({ value, label: m[value] }))]}
        onValueChange={value => setCategory(value && value !== 'all' ? value as ChangeCategory : '')} />
      <YearbookSectionData channel="games" key={category} selection={selection} section="changes" title={m.changes} category={category || undefined}>{(page, pages) => page.items.length ? <>
        {figures([[m.changedGames, page.games], [m.eventCount, page.total]])}
        <ul className={styles.records}>{page.items.map(change => <li key={change.id}>
          <div>{gameLink(change)}<p>{changeLabels[change.code]?.[locale === 'zh' ? 0 : 1] ?? m[change.category]}</p></div>
          <div>
            <p>{[change.category === 'price' && change.market?.toUpperCase(), change.currency,
              [changeValue(change.before, change, locale), changeValue(change.after, change, locale)].join(' → ')].filter(Boolean).join(' · ')}</p>
            <p className={base.note}>
              {change.previous_observed_at && <><time dateTime={change.previous_observed_at}>{utcDate(change.previous_observed_at, locale, true)}</time> – </>}
              <time dateTime={change.observed_at}>{m.confirmed} {utcDate(change.observed_at, locale, true)}</time>
            </p>
          </div>
        </li>)}</ul>
        {pages}
      </> : empty}</YearbookSectionData>
    </section>
    <section aria-labelledby="annual-updates">
      <SectionHeader id="annual-updates" title={m.updates} description={m.updatesNote} />
      <YearbookSectionData channel="games" selection={selection} section="updates" title={m.updates}>{items => items.length ? <ul className={styles.records}>{items.map(item => <li key={item.article_id}>
        <div>
          <InternalLink to={gamePath(item)} search={{ article: item.article_id }} hash="news" preload={false} lang={item.locale}>{item.title}</InternalLink>
          <p className={base.note} lang={gameCopy(item)?.locale}>{gameCopy(item)?.name}</p>
          {item.summary && <p lang={item.locale}>{item.summary}</p>}
        </div>
        <time dateTime={item.published_at}>{utcDate(item.published_at, locale)}</time>
      </li>)}</ul> : empty}</YearbookSectionData>
    </section>
    <section aria-labelledby="annual-attention">
      <SectionHeader id="annual-attention" title={m.attention} description={m.attentionNote} />
      <YearbookSectionData channel="games" selection={selection} section="attention" title={m.attention}>{data => data.views !== null && data.clicks !== null ? <>
        {figures([[m.views, data.views], [m.clicks, data.clicks]])}
        <div className={styles.columns}>
          {!!data.view_leaders.length && rankings(m.views, data.view_leaders)}
          {!!data.click_leaders.length && rankings(m.clicks, data.click_leaders)}
        </div>
      </> : empty}</YearbookSectionData>
    </section>
  </>
}

function PlayerTrend({ data, selection }: { data: Players; selection: YearbookSelection }) {
  const { year, locale } = selection
  const m = gamesYearbookCopy[locale]
  const format = new Intl.NumberFormat(locale, { maximumFractionDigits: 2 }).format
  const dates = data.months.map(({ month }) => Date.parse(String(year).padStart(4, '0') + '-' + String(month).padStart(2, '0') + '-01T00:00:00Z'))
  const date = new Intl.DateTimeFormat(locale, { timeZone: 'UTC', month: 'short' })
  const tracks = [{ id: 'players', name: m.monthlyPlayers, color: 'blue' as const, values: data.months.map(row => row.average), width: 2 }]
  return <div className={styles.playerTrend}>
    <Suspense fallback={<Skeleton className={base.chartSkeleton} />}>
      <Trend title={m.monthlyPlayers} scope={'yearbook/' + year + '/players'} dates={dates} tracks={tracks}
        formatDate={date.format} formatValue={format} keyboardHint={m.chartHint} missing={m.unknown}
        describe={instant => {
          const row = data.months[dates.indexOf(instant)]
          return { date: date.format(instant), rows: [
            { label: m.monthlyPlayers, value: row.average == null ? row.started ? m.unknown : m.notYet : format(row.average), color: 'blue' },
            { label: m.playerGames, value: row.games == null ? row.started ? m.unknown : m.notYet : format(row.games), color: 'blue' },
            { label: m.samples, value: row.samples == null ? row.started ? m.unknown : m.notYet : format(row.samples), color: 'blue' },
          ] }
        }} />
    </Suspense>
    <table className={styles.months}>
      <thead><tr><th scope="col">{m.month}</th><th scope="col">{m.playerGames}</th><th scope="col">{m.samples}</th><th scope="col">{m.monthlyPlayers}</th></tr></thead>
      <tbody>{data.months.map((row, i) => <tr key={row.month}><th scope="row">{date.format(dates[i])}</th>
        <td>{row.games ?? '—'}</td><td>{row.samples == null ? '—' : format(row.samples)}</td>
        <td>{row.average == null ? row.started ? m.unknown : m.notYet : format(row.average)}</td>
      </tr>)}</tbody>
    </table>
  </div>
}

function changeValue(value: YearbookChange['before'], change: YearbookChange, locale: Locale) {
  const m = gamesYearbookCopy[locale]
  if (typeof value === 'boolean') return change.category === 'access' ? value ? m.free : m.paid : value ? m.supported : m.unsupported
  if (!value || typeof value !== 'object') return m.unknown
  if (change.category === 'price') {
    const { final, discount, state, currency } = value
    const code = currency || change.currency
    const quote = final !== undefined && code && /^[A-Z]{3}$/.test(code) ? money(final, code, locale)
      : state === 'free' ? m.free : m.unknown
    return discount ? quote + ' (−' + discount + '%)' : quote
  }
  const { window_start, exact_date, precision, state } = value
  const day = exact_date ?? window_start
  return [state === 'available' ? m.available : state === 'upcoming' ? m.upcoming : '', day && precision ? formatTimelineDate(day, locale, precision) : '']
    .filter(Boolean).join(' · ') || m.unknown
}
