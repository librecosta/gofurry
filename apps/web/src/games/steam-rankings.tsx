import { useEffect, useRef, useState } from 'react'
import { ArrowRightIcon } from '@phosphor-icons/react/dist/ssr/ArrowRight'
import { Link, useNavigate, useRouter } from '@tanstack/react-router'
import type { Locale } from '../locale-path'
import { entityPath } from '../catalog/public-path'
import { Button, InternalLink } from '../main/ui/actions'
import { SegmentedControl } from '../main/ui/choices'
import { SearchField } from '../main/ui/fields'
import { MediaFrame } from '../main/ui/media-frame'
import { Pagination } from '../main/ui/navigation'
import { useStoreRegion } from '../preferences'
import { displayCopy, mediaURL } from './data'
import { money, utcDate } from './profile-data'
import { countries, priceMarkets } from './markets'
import { chartSize, rankingPath, readChart, views, type Chart, type ChartQuery, type ChartRow, type View } from './ranking-data'
import styles from './steam-rankings.module.scss'

const copy = {
  zh: { title: '游戏排行', players: '最多人玩', discount: '最高折扣', released: '最新发布', rising: '近期升温',
    rank: '名次', game: '游戏', peak: '24 小时峰值', average: '30 日平均', rate: '折扣', original: '原价', price: '现价',
    date: '发行日期', trend: '近 7 日趋势', previous: '前 7 日均值', recent: '近 7 日均值', growth: '增长率',
    free: '免费', unavailable: '排行加载失败', retry: '重试', loading: '加载中…', empty: '暂无符合条件的游戏。',
    missing: '缺少观测', search: '搜索游戏名称', clear: '清除搜索', noMatch: '此排行中没有匹配的游戏。' },
  en: { title: 'Game Rankings', players: 'Most Played', discount: 'Top Discounts', released: 'Latest Releases', rising: 'Rising',
    rank: 'Rank', game: 'Game', peak: '24h peak', average: '30d avg', rate: 'Discount', original: 'Original', price: 'Current',
    date: 'Released', trend: '7d trend', previous: 'Prior 7d avg', recent: 'Last 7d avg', growth: 'Growth',
    free: 'Free', unavailable: 'Rankings unavailable', retry: 'Retry', loading: 'Loading…', empty: 'No qualifying games yet.',
    missing: 'No observation', search: 'Search game names', clear: 'Clear search', noMatch: 'No matches in this ranking.' },
}
const columns = {
  players: ['peak', 'average'], discount: ['rate', 'original', 'price'], released: ['date', 'price'],
  rising: ['trend', 'previous', 'recent', 'growth'],
} as const
type Column = typeof columns[View][number]

function Trend({ values, label }: { values: (number | null)[]; label: string }) {
  const observed = values.filter(n => n !== null)
  const high = Math.max(...observed)
  const low = Math.min(...observed)
  const points = values.map((n, i) => n === null ? null : [2 + i * 13, high === low ? 13 : 23 - (n - low) * 20 / (high - low)])
  return <svg className={styles.line} viewBox="0 0 82 26" role="img" aria-label={label}>
    <title>{label}</title>
    <path d={points.map((p, i) => p ? (points[i - 1] ? 'L' : 'M') + p.join(' ') : '').join(' ')}
      fill="none" stroke="currentColor" strokeWidth="2" strokeLinejoin="round" strokeLinecap="round" />
    {points.map((p, i) => p && !points[i - 1] && !points[i + 1] && <circle key={i} cx={p[0]} cy={p[1]} r="2" fill="currentColor" />)}
  </svg>
}

function RankingTable({ view, locale, rows, compact = false }: {
  view: View; locale: Locale; rows: ChartRow[]; compact?: boolean
}) {
  const t = copy[locale]
  const store = priceMarkets(locale, useStoreRegion())[0]
  const number = new Intl.NumberFormat(locale, { maximumFractionDigits: 2 })
  const fields = columns[view].filter(key => !compact || !['original', 'previous', 'recent'].includes(key))
  function value(item: ChartRow, key: Column) {
    const price = item.quote?.amounts
    const market = item.quote?.store_country
    switch (key) {
      case 'date': return item.released && <time dateTime={item.released}>{compact ? item.released : utcDate(item.released, locale)}</time>
      case 'rate': return price && '−' + price.discount_percent + '%'
      case 'original': return price && <del>{money(price.initial, price.currency, locale, 'symbol')}</del>
      case 'price': return item.free ? t.free : price
        ? <>{market && market !== store && <small>{market.toUpperCase()} </small>}{money(price.final, price.currency, locale, 'symbol')}</> : '—'
      case 'growth': return item.growth != null && '+' + number.format(item.growth) + '%'
      case 'trend': return item.trend && <Trend values={item.trend}
        label={t.trend + ' · ' + item.trend.map(n => n === null ? t.missing : number.format(n)).join(' / ')} />
      default: return item[key] == null ? '—' : number.format(item[key])
    }
  }
  return <table className={styles.table} data-view={view} data-compact={compact || undefined} aria-label={t[view]}>
    <thead><tr>
      {!compact && <th scope="col" className={styles.rank}>{t.rank}</th>}
      <th scope="col" className={styles.name}>{compact
        ? <InternalLink variant="footer" to={rankingPath(locale)} search={{ view }}>
          {t[view]} <ArrowRightIcon aria-hidden size="0.85em" />
        </InternalLink> : t.game}</th>
      {fields.map(key => <th key={key} data-field={key} scope="col">{t[key]}</th>)}
    </tr></thead>
    <tbody>{rows.map(item => {
      const name = displayCopy(item, locale)
      return <tr key={item.public_id}>
        {!compact && <td className={styles.rank}>{item.position}</td>}
        <th scope="row" className={styles.name}>
          <Link to={entityPath('games', item.public_id, item.slug, locale)} preload={false} title={name.name}>
            <MediaFrame ratio="game" src={mediaURL(item.cover?.thumbnail_url) ?? mediaURL(item.cover?.full_url)}
              alt="" loading="lazy" className={styles.cover} emptyLabel="" errorLabel="" />
            <span lang={name.locale}>{name.name}</span>
          </Link>
        </th>
        {fields.map(key => <td key={key} data-field={key} data-label={t[key]}>{value(item, key)}</td>)}
      </tr>
    })}</tbody>
  </table>
}

export type RankingRead = (locale: Locale, view: View, signal: AbortSignal) => Promise<Chart | null>
const preview: RankingRead = async (locale, view, signal) =>
  (await readChart({ data: { locale, view, page: 1, q: '', preview: true }, signal })).chart

function Panel({ locale, view, read }: { locale: Locale; view: View; read: RankingRead }) {
  const ref = useRef<HTMLElement>(null)
  const [chart, setChart] = useState<Chart | null>()
  const [attempt, retry] = useState(0)
  const t = copy[locale]
  useEffect(() => {
    const controller = new AbortController()
    const observer = new IntersectionObserver(([entry]) => {
      if (!entry.isIntersecting) return
      observer.disconnect()
      void read(locale, view, controller.signal).catch(() => null).then(result => {
        if (!controller.signal.aborted) setChart(result)
      })
    }, { rootMargin: '240px' })
    observer.observe(ref.current!)
    return () => { controller.abort(); observer.disconnect() }
  }, [locale, view, read, attempt])
  return <section ref={ref} className={styles.panel} aria-label={t[view]} aria-busy={chart === undefined}>
    <RankingTable view={view} rows={chart?.items ?? []} locale={locale} compact />
    {!chart?.items.length && <div className={styles.status} role="status">{chart === undefined ? t.loading : chart ? t.empty :
      <>{t.unavailable} <Button variant="ghost" size="compact" onClick={() => { setChart(undefined); retry(attempt + 1) }}>{t.retry}</Button></>}</div>}
  </section>
}

export function SteamRankings({ locale, read = preview }: { locale: Locale; read?: RankingRead }) {
  const market = useStoreRegion()
  return <section className={styles.pair} aria-label={copy[locale].title} id="steam-rankings">
    {views.map(view => <Panel key={view + market + locale} locale={locale} view={view} read={read} />)}
  </section>
}

function description(view: View, chart: Chart, locale: Locale) {
  const zh = locale === 'zh'
  const stamp = new Date(chart.as_of)
  const day = (offset: number) => new Date(stamp.getTime() - offset * 86400000).toISOString().slice(0, 10)
  switch (view) {
    case 'rising': return (zh ? 'Steam 玩家日均 · ' : 'Steam daily means · ') + day(7) + ' – ' + day(1) +
      (zh ? ' 对比 ' : ' vs ') + day(14) + ' – ' + day(8) + ' UTC'
    case 'players': return (zh ? 'Steam 玩家采样 · 统计截至 ' : 'Steam samples · as of ') + day(0) + ' ' + stamp.toISOString().slice(11, 16) + ' UTC'
    case 'discount': return chart.market && 'Steam · ' + chart.market.toUpperCase() + ' / ' + countries[chart.market]
    case 'released': return zh ? '按已确认的发行日期排列' : 'Ordered by confirmed release date'
  }
}

export function RankingsPage({ chart, locale, view, page, q }: ChartQuery & { chart: Chart | null; locale: Locale }) {
  const t = copy[locale]
  const zh = locale === 'zh'
  const router = useRouter()
  const navigate = useNavigate()
  const [query, setQuery] = useState(q)
  function visit(next: View, term: string, n = 1) {
    void navigate({ to: rankingPath(locale), search: { view: next, q: term.trim() || undefined, page: n > 1 ? n : undefined } })
  }
  return <section className={styles.page}>
    <h1 className={styles.hidden}>{t.title}</h1>
    <SegmentedControl label={t.title} choices={views.map(value => ({ value, label: t[value] }))} value={view}
      onChange={next => visit(next, q)} />
    <div className={styles.tools}>
      <span>{chart && <>{description(view, chart, locale)} · {chart.total} {zh ? '款游戏' : 'games'}</>}</span>
      <form role="search" onSubmit={event => { event.preventDefault(); visit(view, query) }}>
        <input type="hidden" name="view" value={view} />
        <SearchField hideLabel label={t.search} placeholder={t.search} name="q" maxLength={100} clearLabel={t.clear}
          value={query} onValueChange={term => { setQuery(term); if (!term && q) visit(view, '') }} />
      </form>
    </div>
    {chart ? <>
      <RankingTable rows={chart.items} view={view} locale={locale} />
      {!chart.items.length && <div role="status" className={styles.status}>{q ? t.noMatch : t.empty}</div>}
      {(chart.total > chartSize || page > 1) && <Pagination page={page} pageCount={Math.max(1, Math.ceil(chart.total / chartSize))}
        onPageChange={next => visit(view, q, next)} label={zh ? '排行分页' : 'Ranking pages'}
        pageLabel={n => zh ? '第 ' + n + ' 页' : 'Page ' + n}
        previousLabel={zh ? '上一页' : 'Previous page'} nextLabel={zh ? '下一页' : 'Next page'} />}
    </> : <div role="alert" className={styles.status}>{t.unavailable}
      <Button size="compact" variant="ghost" onClick={() => void router.invalidate()}>{t.retry}</Button></div>}
  </section>
}
