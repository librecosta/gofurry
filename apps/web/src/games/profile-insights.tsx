import { OptionalPanel } from '../page-error'
import { lazy, Suspense, useEffect, useState, type ComponentProps } from 'react'
import { CalendarIcon } from '@phosphor-icons/react/dist/ssr/Calendar'
import { NewspaperIcon } from '@phosphor-icons/react/dist/ssr/Newspaper'
import { TagIcon } from '@phosphor-icons/react/dist/ssr/Tag'
import { entityPath } from '../catalog/public-path'
import type { Locale } from '../locale-path'
import { Button, InternalLink, Link } from '../main/ui/actions'
import { SegmentedControl } from '../main/ui/choices'
import { Metric, Table } from '../main/ui/data-display'
import { SectionHeader } from '../main/ui/editorial'
import { SelectField } from '../main/ui/picker-fields'
import type { TimeSeriesChart as Chart } from '../main/ui/time-series-chart'
import chartStyles from '../main/ui/time-series-chart.module.scss'
import { GamePrice } from './game-card'
import { profileCopy } from './profile-copy'
import { countries, marketOptions, type Country } from './markets'
import { marketOffer, money, newsArticleID, storyURL, utcDate, type CanonicalRelease,
  type GameSource, type InsightPrice, type Insights, type PriceValue, type Profile, type PublicSteamChange, type Story } from './profile-data'
import { readGameExtra } from './profile-load'
import type { ReadyProfile } from './profile'
import styles from './profile-insights.module.scss'

const copy = {
  zh: { overview: '玩家概览', latest: '最新采样', peak: '30 日峰值', average: '30 日平均', trend: '玩家趋势',
    dailyPeak: '每日峰值', dailyAverage: '每日平均', coverage: '近 30 日覆盖', regional: '区域价格',
    market: '市场', original: '原价', current: '当前价格', low: '近一年观测最低价', unavailable: '暂无报价',
    observed: '观测到', noObservation: '无观测', discount: '折扣', price: '价格', release: '发行', news: '公告',
    all: '全部', keys: '用方向键浏览观测值。Home 和 End 跳到第一个和最后一个观测。' },
  en: { overview: 'Player overview', latest: 'Latest sample', peak: '30-day peak', average: '30-day average', trend: 'Player trend',
    dailyPeak: 'Daily peak', dailyAverage: 'Daily average', coverage: '30-day coverage', regional: 'Regional prices',
    market: 'Market', original: 'List price', current: 'Current price', low: 'Observed low, past year', unavailable: 'No quote',
    observed: 'Observed', noObservation: 'No observation', discount: 'Discount', price: 'Price', release: 'Release', news: 'News',
    all: 'All', keys: 'Use the arrow keys to browse observations. Home and End go to the first and last observation.' },
}

const LazyChart = lazy(() => import('../main/ui/time-series-chart').then(module => ({ default: module.TimeSeriesChart })))
function TimeSeriesChart(props: ComponentProps<typeof Chart>) {
  return <Suspense fallback={<div className={chartStyles.chart}>
    {props.tracks.length > 1 && <ul className={chartStyles.legend} aria-hidden>
      {props.tracks.map(track => <li key={track.id}>{track.name}</li>)}
    </ul>}
    <div className={chartStyles.plot}><div className={chartStyles.placeholder}>{props.placeholder}</div></div>
  </div>}>
    <OptionalPanel><LazyChart {...props} /></OptionalPanel>
  </Suspense>
}

const daily = 86400000
const dayKey = (date: number) => new Date(date).toISOString().slice(0, 10)

function Price({ source, market, locale, showOriginal = true }: {
  source: GameSource; market: Country; locale: Locale; showOriginal?: boolean
}) {
  const { quote, free } = marketOffer(source, market)
  const m = profileCopy[locale]
  if (free) return <strong>{m.free}</strong>
  if (!quote?.amounts) return <span className={styles.muted}>{copy[locale].unavailable}</span>
  return <><GamePrice amount={quote.amounts} locale={locale} discount showOriginal={showOriginal} />
    {quote.state === 'zero_price' && <small className={styles.priceStatus}>{m.zeroPrice}</small>}</>
}

function RegionalPrices({ source, locale }: { source: GameSource; locale: Locale }) {
  const c = copy[locale]
  return <section className={styles.section + ' ' + styles.regionalPrices}>
    <SectionHeader title={c.regional} variant="compact" />
    <Table caption={c.regional} hideCaption size="compact" minInlineSize="21rem">
      <thead><tr><th scope="col">{c.market}</th><th scope="col" data-align="numeric">{c.original}</th>
        <th scope="col" data-align="numeric">{c.current}</th><th scope="col" data-align="numeric">{c.low}</th></tr></thead>
      <tbody>{marketOptions.map(({ value, name }) => {
        const { quote, minimum } = marketOffer(source, value)
        const format = (amount: number) => money(amount, countries[value], locale, 'symbol')
        return <tr key={value}><th scope="row">{name[locale]} / {countries[value]}</th>
          <td data-align="numeric">{quote?.amounts ? format(quote.amounts.initial) : '—'}</td>
          <td data-align="numeric"><Price source={source} market={value} locale={locale} showOriginal={false} /></td>
          <td data-align="numeric">{minimum ? format(minimum.amount) : '—'}</td></tr>
      })}</tbody>
    </Table>
  </section>
}

function priceText(point: InsightPrice, currency: Insights['currency'], locale: Locale) {
  const m = profileCopy[locale]
  if (point.state === 'free') return m.free
  if (point.final == null) return copy[locale].unavailable
  const price = money(point.final, currency, locale, 'symbol')
  return point.state === 'zero_price' ? m.zeroPrice + ' (' + price + ')' : price
}

function quoteTransition(before: InsightPrice | undefined, after: InsightPrice, currency: Insights['currency'], locale: Locale) {
  const format = (point: InsightPrice) => {
    const final = priceText(point, currency, locale)
    return point.discount_percent ? final + ' (−' + point.discount_percent + '%)' : final
  }
  return before ? format(before) + ' → ' + format(after) : format(after)
}

function releaseValue(value: PublicSteamChange['after'], locale: Locale) {
  if (typeof value !== 'object' || value === null || !('precision' in value)) return ''
  const { precision, exact_date, year, month, quarter, window_start, window_end } = value as CanonicalRelease
  if (precision === 'day' && (exact_date || window_start)) return utcDate(exact_date ?? window_start!, locale)
  if (precision === 'month' && year && month) return new Intl.DateTimeFormat(locale, { year: 'numeric', month: 'long', timeZone: 'UTC' })
    .format(new Date(Date.UTC(year, month - 1, 1)))
  if (precision === 'quarter' && year && quarter) return locale === 'zh' ? year + ' 年第 ' + quarter + ' 季度' : 'Q' + quarter + ' ' + year
  if (precision === 'year' && year) return String(year)
  if (window_start && window_end) return utcDate(window_start, locale) + ' – ' + utcDate(window_end, locale)
  return ''
}

function eventQuote(value: PublicSteamChange['after']): InsightPrice | undefined {
  if (typeof value !== 'object' || value === null || !('currency' in value)) return
  const p = value as PriceValue
  return { state: p.state, original: p.original ?? null, final: p.final ?? null, discount_percent: p.discount ?? null }
}

const releaseEvents: Record<string, [string, string]> = {
  game_became_available: ['观测到游戏可用', 'Game observed available'],
  game_availability_withdrawn: ['回到待发行状态', 'Returned to upcoming'],
  game_release_plan_changed: ['发行计划变化', 'Release plan changed'],
}

type Event = { id: string; date: string; kind: 'price' | 'release' | 'news'; title: string; detail?: string; story?: Story; observed?: boolean }

function timelineEvents(data: Insights, profile: Profile, locale: Locale): Event[] {
  const m = profileCopy[locale]
  const items: Event[] = data.price_changes.map(point => ({
    id: point.observation_id, date: point.observed_at, kind: 'price',
    title: m.priceChange, detail: quoteTransition(point.previous, point, data.currency, locale),
  }))
  const quoteKey = (day: string, before: InsightPrice | undefined, after: InsightPrice) =>
    [day, before?.state, before?.original, before?.final, before?.discount_percent,
      after.state, after.original, after.final, after.discount_percent].join('/')
  const priceTransitions = new Set(data.price_changes.map(point => quoteKey(point.day, point.previous, point)))
  const handled = new Set<string>()
  const release = profile.release
  const releaseDay = profile.release_state === 'released' && release?.app_id === data.app_id && release?.precision === 'day' &&
    release.day && release.day >= data.from_day && release.day <= data.through_day ? release.day : undefined
  if (releaseDay) items.push({ id: 'release/' + releaseDay, date: releaseDay, kind: 'release', title: m.released })
  for (const change of data.changes ?? []) {
    const release = releaseEvents[change.code]
    if (release) {
      const before = releaseValue(change.before, locale)
      const after = releaseValue(change.after, locale)
      if (change.code === 'game_became_available' && releaseDay && after === utcDate(releaseDay, locale)) continue
      const key = [change.day, change.code, before, after].join('/')
      if (handled.has(key)) continue
      handled.add(key)
      items.push({ id: key, kind: 'release', date: change.day, observed: true, title: release[locale === 'zh' ? 0 : 1],
        detail: before && after && before !== after ? before + ' → ' + after : after || undefined })
    } else if (change.market === data.store_country) {
      const before = eventQuote(change.before)
      const after = eventQuote(change.after)
      if (!after) continue
      const key = quoteKey(change.day, before, after)
      if (priceTransitions.has(key)) continue
      priceTransitions.add(key)
      items.push({ id: key, kind: 'price', date: change.day, title: m.priceChange,
        detail: quoteTransition(before, after, data.currency, locale) })
    }
  }
  for (const story of data.news) items.push({ id: story.app_id + '/' + story.gid, kind: 'news',
    date: story.published_at, title: story.title, story })
  return items.sort((a, b) => b.date.localeCompare(a.date))
}

function Timeline({ data, page }: { data: Insights; page: ReadyProfile }) {
  const { locale, profile } = page
  const m = profileCopy[locale]
  const c = copy[locale]
  const [kind, setKind] = useState<'all' | Event['kind']>('all')
  const types = [
    { value: 'all', label: c.all }, { value: 'price', label: c.price }, { value: 'release', label: c.release }, { value: 'news', label: c.news },
  ] as const
  const events = timelineEvents(data, profile, locale).filter(event => kind === 'all' || event.kind === kind)
  const icons = { price: TagIcon, release: CalendarIcon, news: NewspaperIcon }
  return <section className={styles.section}>
    <div className={styles.heading}>
      <SectionHeader title={m.timeline} variant="compact" />
      <SegmentedControl label={m.timeline} value={kind} choices={types} onChange={setKind} />
    </div>
    {events.length ? <ol className={styles.events}>{events.map(event => {
      const Icon = icons[event.kind]
      const article = event.story?.article_id
      const external = event.story && storyURL(event.story)
      return <li key={event.id}>
        <span className={styles.eventIcon}><Icon size={16} aria-hidden /><span className={styles.accessible}>{c[event.kind]}</span></span>
        <div>
          {newsArticleID(article) ? <InternalLink variant="footer"
            to={entityPath('games', profile.public_id, profile.slug, locale)} search={{ article }} hash="news">{event.title}</InternalLink>
            : external ? <Link href={external} variant="footer" externalIcon target="_blank">{event.title}</Link>
              : <strong>{event.title}</strong>}
          {event.detail && <span className={styles.eventDetail}>{event.detail}</span>}
        </div>
        <time dateTime={event.date}>{event.observed ? c.observed + ' ' : ''}{utcDate(event.date, locale)}</time>
      </li>
    })}</ol> : <p className={styles.muted}>{m.noTimeline}</p>}
  </section>
}

function Charts({ data, playerData, page, source, market, setMarket, rangeControl, loading }: {
  data?: Insights; playerData?: Insights; page: ReadyProfile; source: GameSource; market: Country
  setMarket: (market: Country) => void; rangeControl: React.ReactNode; loading: React.ReactNode
}) {
  const { locale } = page
  const m = profileCopy[locale]
  const c = copy[locale]
  const days = (history?: Insights) => history
    ? Array.from({ length: history.range }, (_, i) => Date.parse(history.from_day) + i * daily) : []
  const playerDates = days(playerData)
  const priceDates = days(data)
  const players = new Map(playerData?.player_days.map(value => [value.day, value]))
  const quotes = new Map(data?.price_days.map(value => [value.day, value]))
  const formatNumber = new Intl.NumberFormat(locale, { maximumFractionDigits: 2 }).format
  const formatDate = new Intl.DateTimeFormat(locale, { month: 'short', day: 'numeric', timeZone: 'UTC' }).format
  const currency = countries[market]
  const formatPrice = (value: number) => money(value, currency, locale, 'symbol')
  const priceAxis = new Intl.NumberFormat(locale, {
    style: 'currency', currency, minimumFractionDigits: 0, maximumFractionDigits: 2,
  })
  const emptyReading = (date: number) => ({ date: utcDate(dayKey(date), locale), rows: [{ label: c.noObservation, value: '—' }] })
  return <>
    <section className={styles.section}>
      <div className={styles.heading}><SectionHeader title={c.trend} variant="compact" />{rangeControl}</div>
      <TimeSeriesChart title={c.trend} scope={source.external_key} dates={playerDates} formatDate={formatDate}
        formatValue={formatNumber} keyboardHint={c.keys} missing={m.none} placeholder={playerData ? undefined : loading} tracks={[
          { id: 'average', name: c.dailyAverage, color: 'blue', width: 2.5, area: true,
            values: playerDates.map(date => players.get(dayKey(date))?.average ?? null) },
          { id: 'peak', name: c.dailyPeak, color: 'gold', width: 1.9,
            values: playerDates.map(date => players.get(dayKey(date))?.maximum ?? null) },
        ]} describe={date => {
          const point = players.get(dayKey(date))
          return point ? { date: utcDate(point.day, locale), rows: [
            { label: c.dailyAverage, value: formatNumber(point.average), color: 'blue' },
            { label: c.dailyPeak, value: formatNumber(point.maximum), color: 'gold' },
            { label: m.samples, value: formatNumber(point.samples) },
          ] } : emptyReading(date)
        }} />
    </section>
    <RegionalPrices source={source} locale={locale} />
    <section className={styles.section}>
      <div className={styles.heading}>
        <SectionHeader title={m.history} variant="compact" />
        <SelectField size="compact" label={m.market} hideLabel value={market} options={marketOptions}
          onValueChange={next => { const option = marketOptions.find(item => item.value === next); if (option) setMarket(option.value) }} />
      </div>
      <div className={styles.currentPrice}><Price source={source} market={market} locale={locale} /></div>
      <TimeSeriesChart title={m.history} scope={source.external_key + '/' + market} dates={priceDates}
        formatDate={formatDate} formatValue={value => priceAxis.format(value / 100)}
        keyboardHint={c.keys} missing={m.none} placeholder={data ? undefined : playerData ? loading : <span aria-hidden />} tracks={[
          { id: 'price', name: m.history, color: 'amber', step: 'end', width: 2.4, area: true, values: priceDates.map(date => {
            const value = quotes.get(dayKey(date))
            return value?.state === 'free' ? null : value?.final ?? null
          }) },
        ]} describe={date => {
          const point = quotes.get(dayKey(date))
          if (!point) return emptyReading(date)
          return { date: utcDate(point.day, locale), rows: [
            { label: c.original, value: point.original === null ? '—' : formatPrice(point.original) },
            { label: c.current, value: priceText(point, currency, locale), color: 'amber' },
            { label: c.discount, value: point.discount_percent === null ? '—'
              : point.discount_percent ? '−' + point.discount_percent + '%' : '0%' },
          ] }
        }} />
      {!!data?.price_days.length && <p className={styles.coverage}>{locale === 'zh' ? '每日最后一次观测，缺失日期断开显示。' : 'Last observation each day. Gaps mark missing dates.'}</p>}
    </section>
    {data && <Timeline data={data} page={page} />}
  </>
}

export type InsightsSample = (app: string, market: Country, range: number) => Insights
export type InsightsCache = Map<string, { data: Insights; expiresAt: number }>
const insightsReuseMs = 60_000

export default function ProfileInsights({ page, sources, market, onMarketChange, sample, cache }: {
  page: ReadyProfile; sources: GameSource[]; market: Country; onMarketChange: (market: Country) => void; sample?: InsightsSample; cache: InsightsCache
}) {
  const { id, locale } = page
  const m = profileCopy[locale]
  const c = copy[locale]
  const [app, setApp] = useState(sources[0]?.external_key)
  const [range, setRange] = useState(30)
  const [revision, retry] = useState(0)
  const [result, setResult] = useState<{ key: string; data?: Insights }>()
  const sourceKey = [locale, id, app].join('/') + '/'
  const key = sourceKey + market + '/' + range
  const source = sources.find(source => source.external_key === app)
  const cached = cache.get(key)
  const reusable = cached && cached.expiresAt > Date.now() ? cached.data : undefined
  const data = (sample && app ? sample(app, market, range) : undefined) ?? (result?.key === key ? result.data : reusable)
  const previous = result?.key.startsWith(sourceKey) ? result.data : undefined
  const playerData = data ?? (previous?.range === range ? previous : undefined)
  const stats = data?.players ?? previous?.players
  const sizes = Array.from(new Set([...(data?.ranges ?? previous?.ranges ?? [7, 30]), range])).sort((a, b) => a - b)

  useEffect(() => {
    const existing = cache.get(key)
    if (!app || sample || (existing && existing.expiresAt > Date.now())) return
    const controller = new AbortController()
    readGameExtra({ data: { id, locale, app, country: market, range, view: 'insights' }, signal: controller.signal }).then(reply => {
      if (controller.signal.aborted) return
      const value = reply.state === 'ready' && 'price_days' in reply.data && reply.data.store_country === market && reply.data.app_id === app
        ? reply.data : undefined
      if (value) {
        cache.delete(key)
        cache.set(key, { data: value, expiresAt: Date.now() + insightsReuseMs })
        if (cache.size > 12) cache.delete(cache.keys().next().value!)
      }
      setResult({ key, data: value })
    }, () => { if (!controller.signal.aborted) setResult({ key }) })
    return () => controller.abort()
  }, [key, id, locale, app, market, range, revision, sample, cache])

  if (!source) return null
  const number = new Intl.NumberFormat(locale, { maximumFractionDigits: 2 }).format
  const rangeControl = <SegmentedControl label={m.range} value={String(range)}
    choices={sizes.map(value => ({ value: String(value), label: value + (locale === 'zh' ? '日' : 'd') }))}
    onChange={value => setRange(Number(value))} />
  return <div className={styles.insights}>
    <section className={styles.section}>
      <div className={styles.heading}>
        <SectionHeader title={c.overview} variant="compact" />
        {sources.length > 1 ? <SelectField size="compact" label={m.app} hideLabel value={app}
          options={sources.map(item => ({ value: item.external_key, label: 'Steam App ' + item.external_key }))}
          onValueChange={value => { if (value) setApp(value) }} />
          : <span className={styles.coverage}>Steam App {app}</span>}
      </div>
      <div className={styles.metrics}>
        <Metric label={c.latest} value={stats ? number(stats.latest.count) : '—'} />
        <Metric label={c.peak} value={stats ? number(stats.peak) : '—'} />
        <Metric label={c.average} value={stats ? number(stats.average) : '—'} />
      </div>
      <p className={styles.coverage} aria-hidden={!stats}>{stats ? <>{c.latest} <time dateTime={stats.latest.observed_at}>{utcDate(stats.latest.observed_at, locale, true)}</time>
        {' · '}{c.coverage} {stats.days}/30</> : '\u00a0'}</p>
    </section>
    <Charts data={data} playerData={playerData} page={page} source={source} market={market}
      setMarket={onMarketChange} rangeControl={rangeControl} loading={result?.key === key
        ? <div role="status" className={styles.chartLoading}><p>{m.historyError}</p>
          <Button size="compact" variant="secondary" onClick={() => { setResult(undefined); retry(value => value + 1) }}>{m.retry}</Button></div>
        : <span role="status">{m.loading}</span>} />
  </div>
}
