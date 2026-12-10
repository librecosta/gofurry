import { useNavigate, useRouter } from '@tanstack/react-router'
import { lazy, Suspense } from 'react'
import { usePreferences } from '../preferences'
import { Button } from '../main/ui/actions'
import { Metadata, SectionHeader } from '../main/ui/editorial'
import { EmptyState, ErrorState, Skeleton } from '../main/ui/feedback'
import { SelectField } from '../main/ui/picker-fields'
import { channelYearbookNames, channelYearbookPath, type YearbookMonth } from './channel-data'
import type { ChannelYearbookPage } from './channel-load'
import styles from './channel-yearbook.module.scss'

const GamesYearbookSections = lazy(() => import('./games-sections').then(module => ({ default: module.GamesYearbookSections })))
const SitesYearbookSections = lazy(() => import('./sites-sections').then(module => ({ default: module.SitesYearbookSections })))
const Trend = lazy(() => import('../main/ui/time-series-chart').then(module => ({ default: module.TimeSeriesChart })))

const messages = {
  zh: { year: '选择年份', current: '本年度进行中', history: '历史年度', through: '统计截至', headline: '年度统计',
    unavailable: '暂时无法读取年鉴', retry: '重试', emptyOverview: '本年度暂无概览记录', missing: '没有找到这一年度的年鉴',
    scope: '统计基于 GoFurry 当前可公开展示的内容。', trend: '月度趋势', added: '首次公开收录', released: '实际发行',
    gamesChanged: '有变化记录的游戏', news: '官方动态', sitesObserved: '有有效观测的网站',
    operating: '运营状态变化', technical: '技术变化', migrations: '主地址迁移', editions: '个体网站年鉴',
    coverage: '观测覆盖', playerGames: '有玩家观测的游戏', playerDays: '玩家观测游戏日',
    priceGames: '有价格观测的游戏', priceDays: '价格观测游戏日', siteDays: '有效网站观测日', observedDays: '有观测的自然日',
    quarter: (value: number) => `第 ${value} 季度`, yearPrecision: '仅确定年份', datePrecision: '尚无法确定月份的发行记录',
    noValue: '尚未发生', chartHint: '使用方向键查看各月份。', coverageNote: '观测覆盖记录实际取得的观测。',
  },
  en: { year: 'Select year', current: 'Year in progress', history: 'Past year', through: 'Data through', headline: 'Annual statistics',
    unavailable: 'The yearbook is temporarily unavailable', retry: 'Retry', emptyOverview: 'No overview records for this year', missing: 'This yearbook could not be found',
    scope: 'Statistics cover entries currently visible in the GoFurry public catalog.', trend: 'Monthly trends', added: 'First listed', released: 'Released',
    gamesChanged: 'Games with recorded changes', news: 'Official updates', sitesObserved: 'Sites with valid observations',
    operating: 'Operating status changes', technical: 'Technical changes', migrations: 'Primary address changes', editions: 'Individual site yearbooks',
    coverage: 'Observation coverage', playerGames: 'Games with player observations', playerDays: 'Game-days with player observations',
    priceGames: 'Games with price observations', priceDays: 'Game-days with price observations', siteDays: 'Site-days observed', observedDays: 'Calendar days with observations',
    quarter: (value: number) => `Q${value}`, yearPrecision: 'Year only', datePrecision: 'Releases with no confirmed month',
    noValue: 'Not yet occurred', chartHint: 'Use the arrow keys to explore months.', coverageNote: 'Coverage counts recorded observations.',
  },
}

export function ChannelYearbookMissing() {
  const { locale } = usePreferences()
  return <ErrorState heading="h1" title={messages[locale].missing} />
}

export function ChannelYearbookPending() {
  return <div className={styles.report} aria-busy="true"><Skeleton className={styles.headingSkeleton} /><Skeleton className={styles.chartSkeleton} /></div>
}

export function ChannelYearbookView({ page }: { page: ChannelYearbookPage }) {
  const navigate = useNavigate()
  const router = useRouter()
  const { channel, locale, region, year } = page
  const m = messages[locale]
  const name = `${year} ${channelYearbookNames[channel][locale]}`
  if (page.state === 'unavailable') return <article className={styles.report}>
    <h1>{name}</h1>
    <ErrorState title={m.unavailable} action={<Button onClick={() => void router.invalidate()}>{m.retry}</Button>} />
  </article>

  const report = page.report
  const number = new Intl.NumberFormat(locale)
  const cutoff = new Date(Date.parse(report.cutoff) - (report.current ? 0 : 1))
  const date = new Intl.DateTimeFormat(locale, { timeZone: 'UTC', dateStyle: 'medium', timeStyle: report.current ? 'short' : undefined })
  const metrics: [string, number][] = page.channel === 'games' ? [
    [m.released, page.report.metrics.released], [m.added, page.report.metrics.added],
    [m.gamesChanged, page.report.metrics.changed_games], [m.news, page.report.metrics.official_updates],
  ] : [
    [m.added, page.report.metrics.added], [m.sitesObserved, page.report.metrics.observed],
    [m.operating, page.report.metrics.operating_changes], [m.technical, page.report.metrics.technical_changes],
    [m.migrations, page.report.metrics.address_migrations], [m.editions, page.report.metrics.individual_yearbooks],
  ]
  const observations: [string, number][] = page.channel === 'games' ? [
    [m.playerGames, page.report.coverage.player_games], [m.playerDays, page.report.coverage.player_game_days],
    [m.priceGames, page.report.coverage.price_games], [m.priceDays, page.report.coverage.price_game_days],
  ] : [[m.siteDays, page.report.coverage.site_days], [m.observedDays, page.report.coverage.observed_days]]
  const coarseDates: [string, number][] = page.channel === 'games' ? [
    ...page.report.release_quarters.map(({ quarter, games }): [string, number] => [m.quarter(quarter), games]),
    ...(page.report.year_precision_releases ? [[m.yearPrecision, page.report.year_precision_releases] as [string, number]] : []),
  ] : []
  const empty = [...metrics, ...observations].every(([, value]) => value === 0)
  return <article className={styles.report}>
    <header className={styles.header}>
      <div>
        <h1>{name}</h1>
        <Metadata items={[{ text: report.current ? m.current : m.history }, { text: `${m.through} ${date.format(cutoff)} UTC`, dateTime: cutoff.toISOString() }]} />
      </div>
      <SelectField size="compact" label={m.year} hideLabel value={String(year)}
        options={report.years.map(option => ({ value: String(option), label: String(option) }))}
        onValueChange={value => { if (value) void navigate({ href: channelYearbookPath(channel, Number(value), locale, region) }) }} />
    </header>
    <p className={styles.note}>{m.scope}</p>
    {empty ? <EmptyState title={m.emptyOverview} /> : <>
      <section aria-labelledby="annual-statistics">
        <SectionHeader id="annual-statistics" title={m.headline} />
        <Figures entries={metrics} number={number} />
      </section>
      <section aria-labelledby="monthly-trends">
        <SectionHeader id="monthly-trends" title={m.trend} />
        <MonthlyTrend months={report.months} year={year} games={channel === 'games'} locale={locale} number={number} />
        {!!coarseDates.length && <div className={styles.precision}>
          <SectionHeader as="h3" variant="compact" title={m.datePrecision} />
          <Figures entries={coarseDates} number={number} />
        </div>}
      </section>
      {channel === 'games' && <section aria-labelledby="observation-coverage">
        <SectionHeader id="observation-coverage" title={m.coverage} description={m.coverageNote} />
        <Figures entries={observations} number={number} />
      </section>}
    </>}
    {page.channel === 'games' && <Suspense fallback={<Skeleton className={styles.chartSkeleton} />}><GamesYearbookSections key={`${region}/${locale}/${page.mode}/${year}`}
      selection={{ year, locale, mode: page.mode }} region={region} /></Suspense>}
    {page.channel === 'sites' && <Suspense fallback={<Skeleton className={styles.chartSkeleton} />}><SitesYearbookSections
      key={`${region}/${locale}/${page.mode}/${year}`} selection={{ year, locale, mode: page.mode }} region={region} report={page.report} /></Suspense>}
  </article>
}

function Figures({ entries, number }: { entries: [string, number][]; number: Intl.NumberFormat }) {
  return <dl className={styles.figures}>{entries.map(([label, value]) => <div key={label}>
    <dt>{label}</dt><dd>{number.format(value)}</dd>
  </div>)}</dl>
}

function MonthlyTrend({ months, year, games, locale, number }: {
  months: YearbookMonth[]; year: number; games: boolean; locale: 'zh' | 'en'; number: Intl.NumberFormat
}) {
  const m = messages[locale]
  const dates = months.map(({ month }) => Date.parse(`${String(year).padStart(4, '0')}-${String(month).padStart(2, '0')}-01T00:00:00Z`))
  const date = new Intl.DateTimeFormat(locale, { timeZone: 'UTC', month: 'short' })
  const tracks = [
    { id: 'added', name: m.added, color: 'blue' as const, values: months.map(item => item.added), width: 2.4 },
    ...(games ? [{ id: 'released', name: m.released, color: 'gold' as const, values: months.map(item => item.released), width: 2 }] : []),
  ]
  const formatDate = (instant: number) => date.format(instant)
  return <Suspense fallback={<Skeleton className={styles.chartSkeleton} />}>
    <Trend title={m.trend} scope={`${games ? 'games' : 'sites'}/${year}`} dates={dates} tracks={tracks}
      formatDate={formatDate} formatValue={number.format} countValues keyboardHint={m.chartHint} missing={m.noValue}
      describe={instant => ({ date: formatDate(instant), rows: tracks.map(track => {
        const value = track.values[dates.indexOf(instant)]
        return { label: track.name, value: value == null ? m.noValue : number.format(value), color: track.color }
      }) })} />
  </Suspense>
}
