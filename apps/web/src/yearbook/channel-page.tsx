import { CaretLeftIcon } from '@phosphor-icons/react/dist/ssr/CaretLeft'
import { CaretRightIcon } from '@phosphor-icons/react/dist/ssr/CaretRight'
import { useNavigate, useRouter } from '@tanstack/react-router'
import { lazy, Suspense } from 'react'
import { usePreferences } from '../preferences'
import { Button, IconButton } from '../main/ui/actions'
import { Metadata, SectionHeader } from '../main/ui/editorial'
import { EmptyState, ErrorState, Skeleton } from '../main/ui/feedback'
import { SelectField } from '../main/ui/picker-fields'
import { channelYearbookNames, channelYearbookPath, type YearbookMonth } from './channel-data'
import type { ChannelYearbookPage } from './channel-load'
import styles from './channel-yearbook.module.scss'
import gamesStyles from './games-yearbook.module.scss'

const GamesYearbookSections = lazy(() => import('./games-sections').then(module => ({ default: module.GamesYearbookSections })))
const SitesYearbookSections = lazy(() => import('./sites-sections').then(module => ({ default: module.SitesYearbookSections })))
const Trend = lazy(() => import('../main/ui/time-series-chart').then(module => ({ default: module.TimeSeriesChart })))

type Figure = [label: string, value: number, palette?: 'amber' | 'blue' | 'violet' | 'teal']

const messages = {
  zh: { year: '选择年份', previousYear: '上一年度', nextYear: '下一年度', current: '本年度进行中', history: '历史年度', through: '统计截至', headline: '年度统计',
    unavailable: '暂时无法读取年鉴', retry: '重试', emptyOverview: '本年度暂无概览记录', missing: '没有找到这一年度的年鉴',
    scope: '统计基于 GoFurry 当前可公开展示的内容。', trend: '月度趋势', added: '首次公开收录', released: '正式发行',
    gamesChanged: '有变化的游戏', news: '官方动态', sitesObserved: '有有效观测的网站',
    operating: '运营状态变化', technical: '技术变化', migrations: '主地址迁移', editions: '个体网站年鉴',
    quarter: (value: number) => `第 ${value} 季度`, yearPrecision: '仅确定年份', datePrecision: '尚无法确定月份的发行记录',
    noValue: '尚未发生', chartHint: '使用方向键查看各月份。',
  },
  en: { year: 'Select year', previousYear: 'Previous year', nextYear: 'Next year', current: 'Year in progress', history: 'Past year', through: 'Data through', headline: 'Annual statistics',
    unavailable: 'The yearbook is temporarily unavailable', retry: 'Retry', emptyOverview: 'No overview records for this year', missing: 'This yearbook could not be found',
    scope: 'Statistics cover entries currently visible in the GoFurry public catalog.', trend: 'Monthly trends', added: 'First listed', released: 'Official releases',
    gamesChanged: 'Games with changes', news: 'Official updates', sitesObserved: 'Sites with valid observations',
    operating: 'Operating status changes', technical: 'Technical changes', migrations: 'Primary address changes', editions: 'Individual site yearbooks',
    quarter: (value: number) => `Q${value}`, yearPrecision: 'Year only', datePrecision: 'Releases with no confirmed month',
    noValue: 'Not yet occurred', chartHint: 'Use the arrow keys to explore months.',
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
  const metrics: Figure[] = page.channel === 'games' ? [
    [m.released, page.report.metrics.released, 'amber'], [m.added, page.report.metrics.added, 'blue'],
    [m.gamesChanged, page.report.metrics.changed_games, 'violet'], [m.news, page.report.metrics.official_updates, 'teal'],
  ] : [
    [m.added, page.report.metrics.added], [m.sitesObserved, page.report.metrics.observed],
    [m.operating, page.report.metrics.operating_changes], [m.technical, page.report.metrics.technical_changes],
    [m.migrations, page.report.metrics.address_migrations], [m.editions, page.report.metrics.individual_yearbooks],
  ]
  const coarseDates: [string, number][] = page.channel === 'games' ? [
    ...page.report.release_quarters.map(({ quarter, games }): [string, number] => [m.quarter(quarter), games]),
    ...(page.report.year_precision_releases ? [[m.yearPrecision, page.report.year_precision_releases] as [string, number]] : []),
  ] : []
  const games = page.channel === 'games'
  const yearIndex = report.years.indexOf(year)
  const openYear = (value: number) => { void navigate({ href: channelYearbookPath(channel, value, locale, region) }) }
  const chooser = <SelectField size="compact" label={m.year} hideLabel value={String(year)}
    options={report.years.map(value => ({ value: String(value), label: String(value) }))}
    onValueChange={value => { if (value) openYear(Number(value)) }} />
  const empty = page.channel === 'sites' && metrics.every(([, value]) => value === 0) && page.report.coverage.site_days === 0
  return <article className={games ? `${styles.report} ${gamesStyles.report}` : styles.report}>
    <header className={styles.header}>
      <div>
        <h1>{name}</h1>
        <Metadata items={[
          ...(report.current && games ? [] : [{ text: report.current ? m.current : m.history }]),
          { text: `${m.through} ${date.format(cutoff)} UTC`, dateTime: cutoff.toISOString() },
        ]} />
      </div>
      {games ? <div className={gamesStyles.yearChooser}>
        <IconButton aria-label={m.previousYear} disabled={yearIndex >= report.years.length - 1}
          onClick={() => openYear(report.years[yearIndex + 1])}><CaretLeftIcon /></IconButton>
        {chooser}
        <IconButton aria-label={m.nextYear} disabled={yearIndex <= 0}
          onClick={() => openYear(report.years[yearIndex - 1])}><CaretRightIcon /></IconButton>
      </div> : chooser}
    </header>
    {games ? <div className={gamesStyles.overview}>
      <section aria-label={m.headline} className={gamesStyles.overviewMetrics}>
        <Figures entries={metrics} number={number} />
      </section>
      <section aria-labelledby="monthly-trends" className={gamesStyles.overviewTrend}>
        <SectionHeader id="monthly-trends" title={m.trend} variant="compact" />
        <MonthlyTrend months={report.months} year={year} games locale={locale} number={number} />
        {!!coarseDates.length && <p className={gamesStyles.precision}>
          {m.datePrecision}{' · '}{coarseDates.map(([label, value]) => `${label} ${number.format(value)}`).join(' · ')}
        </p>}
      </section>
    </div> : <>
      <p className={styles.note}>{m.scope}</p>
      {empty ? <EmptyState title={m.emptyOverview} /> : <>
        <section aria-labelledby="annual-statistics">
          <SectionHeader id="annual-statistics" title={m.headline} />
          <Figures entries={metrics} number={number} />
        </section>
        <section aria-labelledby="monthly-trends">
          <SectionHeader id="monthly-trends" title={m.trend} />
          <MonthlyTrend months={report.months} year={year} games={false} locale={locale} number={number} />
        </section>
      </>}
    </>}
    {page.channel === 'games' && <Suspense fallback={<Skeleton className={styles.chartSkeleton} />}><GamesYearbookSections key={`${region}/${locale}/${page.mode}/${year}`}
      selection={{ year, locale, mode: page.mode }} region={region} report={page.report} /></Suspense>}
    {page.channel === 'sites' && <Suspense fallback={<Skeleton className={styles.chartSkeleton} />}><SitesYearbookSections
      key={`${region}/${locale}/${page.mode}/${year}`} selection={{ year, locale, mode: page.mode }} region={region} report={page.report} /></Suspense>}
  </article>
}

function Figures({ entries, number }: { entries: Figure[]; number: Intl.NumberFormat }) {
  return <dl className={styles.figures}>{entries.map(([label, value, palette]) => <div key={label} data-palette={palette}>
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
    { id: 'added', name: m.added, color: 'blue' as const, values: months.map(item => item.added), width: 2.4, area: games },
    ...(games ? [{ id: 'released', name: m.released, color: 'gold' as const, values: months.map(item => item.released), width: 2, area: true }] : []),
  ]
  const formatDate = (instant: number) => date.format(instant)
  return <Suspense fallback={<Skeleton className={styles.chartSkeleton} />}>
    <Trend title={m.trend} scope={`${games ? 'games' : 'sites'}/${year}`} dates={dates} tracks={tracks}
      legendPosition={games ? 'after' : undefined} formatDate={formatDate} formatValue={number.format} countValues keyboardHint={m.chartHint} missing={m.noValue}
      describe={instant => ({ date: formatDate(instant), rows: tracks.map(track => {
        const value = track.values[dates.indexOf(instant)]
        return { label: track.name, value: value == null ? m.noValue : number.format(value), color: track.color }
      }) })} />
  </Suspense>
}
