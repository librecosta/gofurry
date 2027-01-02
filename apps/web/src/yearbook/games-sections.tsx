import { OptionalPanel } from '../page-error'
import { lazy, Suspense, useState } from 'react'
import { Link } from '@tanstack/react-router'
import { entityPath } from '../catalog/public-path'
import { displayCopy, stores, systems } from '../games/data'
import { GameCard, GamePlatforms } from '../games/game-card'
import { RankingCover } from '../games/ranking-cover'
import ranking from '../games/steam-rankings.module.scss'
import { text } from '../games/messages'
import { utcDate } from '../games/profile-data'
import type { Locale } from '../locale-path'
import { InternalLink } from '../main/ui/actions'
import { NewsList, SectionHeader } from '../main/ui/editorial'
import { EmptyState, Skeleton } from '../main/ui/feedback'
import { Tabs } from '../main/ui/navigation'
import { SelectField } from '../main/ui/picker-fields'
import { formatTimelineDate } from '../main/ui/timeline-date'
import type { GamesYearbook } from './channel-data'
import { changeCategories, type ChangeCategory, type Players, type Rank, type YearbookChange, type YearbookWork } from './games-data'
import { changeLabels, gamesYearbookCopy } from './games-messages'
import { GamesEventReview } from './games-event-review'
import { YearbookSectionData } from './section-data'
import type { YearbookSelection } from './section-load'
import { YearbookDetails, YearbookDistribution } from './yearbook-ui'
import base from './channel-yearbook.module.scss'
import styles from './games-yearbook.module.scss'

const Trend = lazy(() => import('../main/ui/time-series-chart').then(module => ({ default: module.TimeSeriesChart })))
const workKinds = ['releases', 'discoveries'] as const
type WorkKind = typeof workKinds[number]
type RankEntry = Rank & { samples?: number; days?: number }

export function GamesYearbookSections({ selection, report }: { selection: YearbookSelection; report: GamesYearbook }) {
  const { locale } = selection
  const m = gamesYearbookCopy[locale]
  const [category, setCategory] = useState<ChangeCategory | ''>('')
  const number = new Intl.NumberFormat(locale).format
  const average = new Intl.NumberFormat(locale, { minimumFractionDigits: 1, maximumFractionDigits: 1 }).format
  const observedDate = new Intl.DateTimeFormat(locale, {
    timeZone: 'UTC', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit',
  })
  const observedDateWithYear = new Intl.DateTimeFormat(locale, { timeZone: 'UTC', dateStyle: 'medium', timeStyle: 'short' })
  const empty = <EmptyState title={m.empty} />
  const gamePath = (game: Pick<Rank, 'public_id' | 'slug'>) => entityPath('games', game.public_id, game.slug, locale)
  const gameLink = (game: Pick<Rank, 'public_id' | 'slug' | 'localizations'>) => {
    const copy = displayCopy(game, locale)
    return <InternalLink to={gamePath(game)} preload={false} lang={copy?.locale}>{copy?.name}</InternalLink>
  }
  const figures = (values: [string, number][]) => <dl className={base.compactFigures}>{values.map(([label, value]) => <div key={label}>
    <dt>{label}</dt><dd>{number(value)}</dd>
  </div>)}</dl>
  const rankings = (title: string, metric: string, entries: RankEntry[], { total, format = number }: {
    total?: number; format?: Intl.NumberFormat['format']
  } = {}) => <div className={ranking.panel}>
    <header className={styles.rankHeader}>
      <h3>{title}{total !== undefined && <span> {number(total)}</span>}</h3>
      <span>{metric}</span>
    </header>
    {entries.length ? <ol className={styles.rankList} role="list" aria-label={title}>
      {entries.map((item, index) => {
        const copy = displayCopy(item, locale)
        return <li key={item.public_id}>
          <Link to={gamePath(item)} preload={false}>
            <RankingCover cover={item.cover} />
            <span className={styles.position}>{index + 1}</span>
            <span>
              <strong lang={copy?.locale} title={copy?.name}>{copy?.name ?? item.public_id}</strong>
              {item.samples !== undefined && item.days !== undefined && <span className={styles.rankCoverage}>
                {m.sampleCount(number(item.samples))} · {m.dayCount(number(item.days))}
              </span>}
            </span>
            <strong>{format(item.value)}</strong>
          </Link>
        </li>
      })}
    </ol> : <p className={ranking.status}>{m.emptyRanking}</p>}
  </div>

  return <>
    <AnnualWorks selection={selection} report={report} number={number} />
    <section aria-labelledby="annual-landscape" className={base.section}>
      <SectionHeader id="annual-landscape" title={m.landscape} />
      <YearbookSectionData channel="games" selection={selection} section="landscape" title={m.landscape}>{data => data.games ? <div className={styles.landscape}>
        {(['genres', 'platforms', 'channels'] as const).map(dimension => {
          const { known, items } = data.dimensions[dimension]
          const codes: readonly string[] = dimension === 'platforms' ? systems : stores
          const entries = [...items, ...(known < data.games ? [{ code: '', name: m.unknown, games: data.games - known }] : [])].map(item => {
            const recognized = codes.includes(item.code)
            const label = item.name ?? (recognized ? text[locale][item.code as typeof systems[number] | typeof stores[number]] : item.code)
            return { id: item.code, label, value: item.games, unknown: !item.code,
              icon: recognized && dimension === 'platforms' ? <GamePlatforms systems={[item.code as typeof systems[number]]} locale={locale} /> : undefined }
          })
          return <YearbookDistribution key={dimension} title={m[dimension]} entries={entries} total={data.games} locale={locale} />
        })}
      </div> : empty}</YearbookSectionData>
    </section>
    <section aria-labelledby="annual-players" className={base.section}>
      <SectionHeader id="annual-players" title={m.players} />
      <YearbookSectionData channel="games" selection={selection} section="players" title={m.players}>{data => data.games ? <>
        {figures([[m.playerGames, data.games], [m.samples, data.samples], [m.days, data.days]])}
        <PlayerTrend data={data} selection={selection} average={average} />
        <div className={ranking.pair}>
          {rankings(m.peak, m.peakValue, data.peak)}
          {rankings(m.average, m.averageValue, data.average, { format: average })}
        </div>
      </> : empty}</YearbookSectionData>
    </section>
    <div className={base.section + ' ' + styles.activity}>
      <section aria-labelledby="annual-changes">
        <div className={base.changeHeader}>
          <SectionHeader id="annual-changes" title={m.changes} />
          <SelectField label={m.category} size="compact" hideLabel value={category || 'all'}
            options={[{ value: 'all', label: m.all }, ...changeCategories.map(value => ({ value, label: m[value] }))]}
            onValueChange={value => setCategory(changeCategories.find(item => item === value) ?? '')} />
        </div>
        <YearbookSectionData channel="games" key={category} selection={selection} section="changes" title={m.changes} category={category || undefined}>{(page, pages) => <>
          <div className={base.changeSummary}>
            {report.coverage.price_game_days > 0 && <p className={base.note}>
              {m.priceCoverage(number(report.coverage.price_games), number(report.coverage.price_game_days))}
            </p>}
            <p className={base.note}>{m.events(number(page.total), number(page.games))}</p>
          </div>
          {page.items.length ? <>
            <ul className={base.records}>{page.items.map(change => {
              const current = new Date(change.observed_at)
              const previous = change.previous_observed_at ? new Date(change.previous_observed_at) : null
              const date = previous && previous.getUTCFullYear() !== current.getUTCFullYear() ? observedDateWithYear : observedDate
              const observed = previous ? date.formatRange(previous, current) : date.format(current)
              return <li key={change.id}>
                <div className={base.changeHeadline}>
                  {gameLink(change)}
                  <span>{changeLabels[change.code]?.[locale === 'zh' ? 0 : 1] ?? m[change.category]}</span>
                </div>
                <p className={base.changeValues}>{[change.market?.toUpperCase(), change.currency,
                  [changeValue(change.before, change, locale), changeValue(change.after, change, locale)].join(' → ')].filter(Boolean).join(' · ')}</p>
                <p className={base.note}>{m.observed} {observed} UTC</p>
              </li>
            })}</ul>
            {pages}
          </> : empty}
        </>}</YearbookSectionData>
      </section>
      <section aria-labelledby="annual-updates">
        <SectionHeader id="annual-updates" title={m.updates} />
        <YearbookSectionData channel="games" selection={selection} section="updates" title={m.updates}>{items => items.length ?
          <NewsList compact renderTitle={item => <InternalLink to={item.href} search={{ article: item.id }} hash="news" preload={false}
            variant="footer" className={styles.newsLink}>{item.title}</InternalLink>} items={items.map(item => {
            const game = displayCopy(item, locale)
            return {
              id: item.article_id, href: gamePath(item), title: item.title, lang: item.locale, summary: item.summary, source: game?.name ?? item.public_id,
              sourceLang: game?.locale, published: { dateTime: item.published_at, text: utcDate(item.published_at, locale) },
            }
          })} /> : empty}
        </YearbookSectionData>
      </section>
    </div>
    <GamesEventReview selection={selection} />
    <section aria-labelledby="annual-attention" className={base.section}>
      <SectionHeader id="annual-attention" title={m.attention} />
      <YearbookSectionData channel="games" selection={selection} section="attention" title={m.attention}>{data => data.views !== null && data.clicks !== null ?
        <div className={ranking.pair}>
          {rankings(m.views, m.viewValue, data.view_leaders, { total: data.views })}
          {rankings(m.clicks, m.clickValue, data.click_leaders, { total: data.clicks })}
        </div> : empty}</YearbookSectionData>
    </section>
  </>
}

function AnnualWorks({ selection, report, number }: {
  selection: YearbookSelection; report: GamesYearbook; number: Intl.NumberFormat['format']
}) {
  const { locale } = selection
  const m = gamesYearbookCopy[locale]
  const totals = { releases: report.metrics.released, discoveries: report.metrics.added }
  const [selected, setSelected] = useState<WorkKind>(() => !totals.releases && totals.discoveries ? 'discoveries' : 'releases')
  return <section aria-labelledby="annual-works" className={base.section}>
    <SectionHeader id="annual-works" title={m.works} />
    <Tabs.Root value={selected} onValueChange={setSelected}>
      <Tabs.List aria-label={m.works}>
        {workKinds.map(kind => <Tabs.Tab key={kind} value={kind}>
          {m[kind]} <span className={base.tabCount}>{number(totals[kind])}</span>
        </Tabs.Tab>)}
      </Tabs.List>
      {workKinds.map(kind => <Tabs.Panel key={kind} value={kind} keepMounted>
        <YearbookSectionData channel="games" selection={selection} section={kind} title={m[kind]} active={selected === kind}>{(page, pages) => page.items.length ? <>
          <ul className={styles.cards} role="list">
            {page.items.map(game => <li key={game.public_id}>
              <GameCard shape="yearbook" game={game} locale={locale}
                presentation={kind === 'discoveries' ? 'added' : undefined}
                value={kind === 'releases' ? annualReleaseDate(game.release_window, locale) : undefined} />
            </li>)}
          </ul>
          {pages}
        </> : <EmptyState title={m.empty} />}</YearbookSectionData>
      </Tabs.Panel>)}
    </Tabs.Root>
  </section>
}

function annualReleaseDate(window: YearbookWork['release_window'], locale: Locale) {
  if (!window) return null
  const { precision, window_start: start } = window
  const label = formatTimelineDate(start, locale, precision)
  if (precision === 'quarter') return label
  return <time dateTime={start.slice(0, precision === 'year' ? 4 : precision === 'month' ? 7 : 10)}>{label}</time>
}

function PlayerTrend({ data, selection, average }: {
  data: Players; selection: YearbookSelection; average: Intl.NumberFormat['format']
}) {
  const { year, locale } = selection
  const m = gamesYearbookCopy[locale]
  const number = new Intl.NumberFormat(locale).format
  const dates = data.months.map(({ month }) => Date.parse(String(year).padStart(4, '0') + '-' + String(month).padStart(2, '0') + '-01T00:00:00Z'))
  const date = new Intl.DateTimeFormat(locale, { timeZone: 'UTC', month: 'short' })
  const tracks = [{ id: 'players', name: m.monthlyPlayers, color: 'blue' as const, values: data.months.map(row => row.average), width: 2 }]
  return <div className={styles.playerTrend}>
    <Suspense fallback={<Skeleton className={base.chartSkeleton} />}>
      <OptionalPanel>
        <Trend title={m.monthlyPlayers} scope={'yearbook/' + year + '/players'} dates={dates} tracks={tracks}
          formatDate={date.format} formatValue={average} keyboardHint={m.chartHint} missing={m.unknown}
          describe={instant => {
            const row = data.months[dates.indexOf(instant)]
            return { date: date.format(instant), rows: [
              { label: m.monthlyPlayers, value: row.average == null ? row.started ? m.unknown : m.notYet : average(row.average), color: 'blue' },
              { label: m.playerGames, value: row.games == null ? row.started ? m.unknown : m.notYet : number(row.games), color: 'blue' },
              { label: m.samples, value: row.samples == null ? row.started ? m.unknown : m.notYet : number(row.samples), color: 'blue' },
            ] }
          }} />
      </OptionalPanel>
    </Suspense>
    <YearbookDetails label={m.monthlyTable}>
      <table className={base.detailTable}>
        <thead><tr><th scope="col">{m.month}</th><th scope="col">{m.playerGames}</th><th scope="col">{m.samples}</th><th scope="col">{m.monthlyPlayers}</th></tr></thead>
        <tbody>{data.months.map((row, i) => <tr key={row.month}><th scope="row">{date.format(dates[i])}</th>
          <td>{row.games == null ? '—' : number(row.games)}</td><td>{row.samples == null ? '—' : number(row.samples)}</td>
          <td>{row.average == null ? row.started ? m.unknown : m.notYet : average(row.average)}</td>
        </tr>)}</tbody>
      </table>
    </YearbookDetails>
  </div>
}

function changeValue(value: YearbookChange['before'], change: YearbookChange, locale: Locale) {
  const m = gamesYearbookCopy[locale]
  if (typeof value === 'boolean') return change.category === 'access' ? value ? m.free : m.paid : value ? m.supported : m.unsupported
  if (!value || typeof value !== 'object') return m.unknown
  if (change.category === 'price') {
    const { final, discount, state, currency } = value
    const code = currency || change.currency
    const quote = final !== undefined && code && /^[A-Z]{3}$/.test(code)
      ? new Intl.NumberFormat(locale, { style: 'currency', currency: code, currencyDisplay: 'code' }).formatToParts(final / 100)
        .filter(part => part.type !== 'currency' || code !== change.currency).map(part => part.value).join('').trim()
      : state === 'free' ? m.free : m.unknown
    return discount ? quote + ' (−' + discount + '%)' : quote
  }
  const { window_start, exact_date, precision, state } = value
  const day = exact_date ?? window_start
  return [state === 'available' ? m.available : state === 'upcoming' ? m.upcoming : '', day && precision ? formatTimelineDate(day, locale, precision) : '']
    .filter(Boolean).join(' · ') || m.unknown
}
