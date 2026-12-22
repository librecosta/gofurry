import { useEffect, useId, useRef, useState } from 'react'
import type { Locale } from '../locale-path'
import { Button } from '../main/ui/actions'
import { SegmentedControl } from '../main/ui/choices'
import { SectionHeader } from '../main/ui/editorial'
import { Pagination } from '../main/ui/navigation'
import { SelectField } from '../main/ui/picker-fields'
import { GameCard, GamePrice } from './game-card'
import type { GameCardSummary, Game } from './data'
import { money } from './profile-data'
import { useStoreRegion } from '../preferences'
import { priceMarkets, budgets, countries, marketOptions, type Country } from './markets'
import styles from './steam-rankings.module.scss'

export type SteamRank = Omit<GameCardSummary, 'editorial_tags'> & {
  latest?: number; observed_peak_24h?: number; observed_average_30d?: number
  quote?: Game['price_summary']
}
type Results = { items: SteamRank[]; after?: string }
export type RankingRead = (kind: 'players' | 'market', query: URLSearchParams, signal: AbortSignal) => Promise<Results>

const pageSize = 15
const maxPages = 4
const playerModes = ['latest', 'peak_24h', 'average_30d'] as const
const marketModes = ['discount', 'price', 'budget'] as const
const copy = {
  en: { title: 'Steam Rankings', players: 'Players', market: 'Market', latest: 'Latest sample', peak_24h: '24-hour peak',
    average_30d: '30-day average', discount: 'Discounts', price: 'Highest price', budget: 'Budget', empty: 'No qualifying Steam data.',
    loading: 'Loading…', retry: 'Retry', previous: 'Previous page', next: 'Next page', max: 'Price range', currency: 'Store market' },
  zh: { title: 'Steam 排行', players: '玩家人数', market: '市场', latest: '最新采样', peak_24h: '24 小时峰值',
    average_30d: '近 30 日平均', discount: '折扣', price: '高价', budget: '低价', empty: '暂无符合条件的 Steam 数据。',
    loading: '加载中…', retry: '重试', previous: '上一页', next: '下一页', max: '价格区间', currency: '商店市场' },
}

const readRankings: RankingRead = async (kind, query, signal) => {
  const response = await fetch('/api/v1/games/rankings/' + kind + '?' + query, { signal })
  if (!response.ok) throw new Error('Rankings unavailable')
  return await response.json() as Results
}

export function SteamRankings({ locale, read = readRankings }: { locale: Locale; read?: RankingRead }) {
  const id = useId()
  const region = useStoreRegion()
  const ref = useRef<HTMLElement>(null)
  const [visible, setVisible] = useState(false)
  useEffect(() => {
    const node = ref.current
    if (!node) return
    const observer = new IntersectionObserver(([entry]) => {
      if (entry.isIntersecting) { setVisible(true); observer.disconnect() }
    }, { rootMargin: '220px' })
    observer.observe(node)
    return () => observer.disconnect()
  }, [])
  return <section aria-labelledby={id} ref={ref} className={styles.rankings}>
    <SectionHeader id={id} title={copy[locale].title} />
    <div className={styles.pair}>
      <Ranking key={'players-' + locale} locale={locale} visible={visible} kind="players" read={read} />
      <Ranking key={locale + region} locale={locale} visible={visible} kind="market" read={read} />
    </div>
  </section>
}

function Ranking({ locale, visible, kind, read }: {
  locale: Locale; visible: boolean; kind: 'players' | 'market'; read: RankingRead
}) {
  const t = copy[locale]
  const modes = kind === 'players' ? playerModes : marketModes
  const [mode, setMode] = useState<typeof modes[number]>(modes[0])
  const region = useStoreRegion()
  const [market, setMarket] = useState<Country>(() => priceMarkets(locale, region)[0])
  const thresholds = budgets[countries[market]]
  const [budget, setBudget] = useState(thresholds[0])
  const [cursors, setCursors] = useState([''])
  const [page, setPage] = useState(0)
  const [attempt, setAttempt] = useState(0)
  const [result, setResult] = useState<{ key: string; page: number; mode: typeof mode; list?: Results }>()
  const query = new URLSearchParams({ locale, sort: mode, limit: String(pageSize) })
  if (kind === 'market') query.set('market', market)
  if (mode === 'budget') query.set('budget', String(budget * 100))
  if (cursors[page]) query.set('after', cursors[page])
  const params = query.toString()
  const key = params + '#' + attempt

  useEffect(() => {
    if (!visible) return
    const controller = new AbortController()
    void read(kind, new URLSearchParams(params), controller.signal).then(list => {
      if (!controller.signal.aborted) setResult({ key, page, mode, list })
    }).catch(() => { if (!controller.signal.aborted) setResult({ key, page, mode }) })
    return () => controller.abort()
  }, [visible, key, kind, params, page, mode, read])

  function first() { setResult(undefined); setPage(0); setCursors(['']) }
  const current = result?.key === key ? result : undefined
  const pending = visible && !current
  const displayed = result?.list?.items.length ? result : undefined
  const number = new Intl.NumberFormat(locale === 'zh' ? 'zh-CN' : 'en-US', { maximumFractionDigits: 1 })

  function changePage(next: number) {
    const cursor = current?.list?.after
    const index = next - 1
    if (index < 0 || index >= maxPages || (index > page && !cursor)) return
    if (index > page && cursor) setCursors(old => [...old.slice(0, page + 1), cursor])
    setPage(index)
  }

  return <section className={styles.ranking} aria-label={t[kind]}>
    <div className={styles.header}>
      <SectionHeader title={t[kind]} variant="compact" as="h3" />
      {kind === 'market' && <SelectField label={t.currency} hideLabel size="compact" value={market}
        options={marketOptions}
        onValueChange={value => {
          const next = marketOptions.find(option => option.value === value)
          if (!next || next.value === market) return
          setMarket(next.value)
          setBudget(next.caps[0])
          first()
        }} />}
    </div>
    <div className={styles.controls}>
      <SegmentedControl label={t[kind]} choices={modes.map(value => ({ value, label: t[value] }))} value={mode}
        onChange={value => { if (value !== mode) { setMode(value); first() } }} />
      {mode === 'budget' && <SelectField label={t.max} hideLabel size="compact" value={String(budget)}
        options={thresholds.map((price, i) => {
          const display = (value: number) => money(value * 100, countries[market], locale, 'symbol').replace(/\.00$/, '')
          const label = i ? display(thresholds[i - 1]) + ' – ' + display(price)
            : display(price) + (locale === 'zh' ? ' 及以下' : ' or less')
          return { value: String(price), label }
        })}
        onValueChange={value => { if (value && Number(value) !== budget) { setBudget(Number(value)); first() } }} />}
    </div>
    <div aria-busy={pending}>
      {displayed?.list ? <ol className={styles.rows} start={displayed.page * pageSize + 1} inert={pending}>
        {displayed.list.items.map((row, index) => {
          const amount = row.quote?.amounts
          const score = displayed.mode === 'latest' ? row.latest
            : displayed.mode === 'peak_24h' ? row.observed_peak_24h : row.observed_average_30d
          return <li key={row.public_id}><GameCard game={{ ...row, editorial_tags: [] }} rank={displayed.page * pageSize + index + 1}
            shape="row" rowMedia="flush" locale={locale}
            value={kind === 'players' && score !== undefined ? number.format(score)
              : amount ? <GamePrice amount={amount} locale={locale} discount={displayed.mode === 'discount'} /> : null} /></li>
        })}
      </ol> : visible && <div className={styles.status} role="status">
        {current?.list ? t.empty : current
          ? <Button variant="secondary" size="compact" onClick={() => setAttempt(n => n + 1)}>{t.retry}</Button>
          : t.loading}
      </div>}
    </div>
    {result && (result.page > 0 || result.list?.after) && <Pagination variant="compact" page={result.page + 1}
      pageCount={result.list && !result.list.after ? result.page + 1 : maxPages} label={t[kind]} previousLabel={t.previous}
      nextLabel={t.next} disabled={!current?.list} onPageChange={changePage} />}
  </section>
}
