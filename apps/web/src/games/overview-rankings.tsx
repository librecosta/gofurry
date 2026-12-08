import { useEffect, useRef, useState } from 'react'
import type { Locale, Region } from '../locale-path'
import { SectionHeader } from '../main/ui/editorial'
import { GameCard } from './game-card'
import type { GameCardSummary, Game } from './data'
import { money } from './profile-data'
import styles from './overview.module.scss'

type Rank = Omit<GameCardSummary, 'editorial_tags'> & {
  latest?: number; observed_peak_30d?: number; observed_average_30d?: number
  quote?: Game['price_summary']
}
type Results = { items: Rank[]; after?: string }
const playerModes = ['latest', 'peak_30d', 'average_30d'] as const
const marketModes = ['discount', 'price', 'budget'] as const
const thresholds = { cn: [10,15,20,25], us: [5,10,15,20], hk: [20,40,60,80] }
const currencies = { cn: 'CNY', us: 'USD', hk: 'HKD' }
const copy = {
  en: { title: 'Steam Rankings', players: 'Players', market: 'Market', latest: 'Latest sample', peak_30d: '30-day peak',
    average_30d: '30-day average', discount: 'Discounts', price: 'Highest price', budget: 'Budget', empty: 'No qualifying Steam data.',
    loading: 'Loading…', retry: 'Retry', previous: 'Previous', next: 'Next', max: 'Maximum price' },
  zh: { title: 'Steam 排行', players: '玩家人数', market: '市场', latest: '最新采样', peak_30d: '近 30 日峰值',
    average_30d: '近 30 日平均', discount: '折扣', price: '高价', budget: '低价', empty: '暂无符合条件的 Steam 数据。',
    loading: '加载中…', retry: '重试', previous: '上一页', next: '下一页', max: '价格上限' },
}

export function SteamRankings({ locale, region }: { locale: Locale; region: Region }) {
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
  const t = copy[locale]
  return <section aria-labelledby="steam-rankings" ref={ref}>
    <SectionHeader id="steam-rankings" title={t.title} />
    <div className={styles.pair}>
      <Ranking locale={locale} region={region} visible={visible} kind="players" />
      <Ranking locale={locale} region={region} visible={visible} kind="market" />
    </div>
  </section>
}

function Ranking({ locale, region, visible, kind }: { locale: Locale; region: Region; visible: boolean; kind: 'players' | 'market' }) {
  const t = copy[locale]
  const modes = kind === 'players' ? playerModes : marketModes
  const [mode, setMode] = useState<typeof modes[number]>(modes[0])
  const [market, setMarket] = useState<keyof typeof thresholds>(region === 'CN' ? 'cn' : 'us')
  const [budget, setBudget] = useState(thresholds[market][0])
  const [cursors, setCursors] = useState([''])
  const [page, setPage] = useState(0)
  const [attempt, setAttempt] = useState(0)
  const [result, setResult] = useState<{ key: string; list?: Results }>()
  const query = new URLSearchParams({ locale, sort: mode, limit: '15' })
  if (kind === 'market') query.set('market', market)
  if (mode === 'budget') query.set('budget', String(budget * 100))
  if (cursors[page]) query.set('after', cursors[page])
  const path = '/api/v1/games/rankings/' + kind + '?' + query
  const key = path + '#' + attempt

  useEffect(() => {
    if (!visible) return
    const controller = new AbortController()
    void fetch(path, { signal: controller.signal }).then(async response => {
      if (!response.ok) throw new Error()
      const list = await response.json() as Results
      setResult({ key, list })
    }).catch(() => { if (!controller.signal.aborted) setResult({ key }) })
    return () => controller.abort()
  }, [visible, key, path])

  function first() { setPage(0); setCursors(['']) }
  const current = result?.key === key ? result : undefined
  const number = new Intl.NumberFormat(locale === 'zh' ? 'zh-CN' : 'en-US', { maximumFractionDigits: 1 })
  return <section className={styles.ranking} aria-label={t[kind]}>
    <SectionHeader title={t[kind]} variant="compact" as="h3" />
    <div className={styles.controls}>
      {modes.map(item => <button type="button" key={item} aria-pressed={mode === item} onClick={() => { setMode(item); first() }}>{t[item]}</button>)}
      {kind === 'market' && <select aria-label={t.market} value={market} onChange={event => {
        const value = event.target.value as typeof market
        setMarket(value); setBudget(thresholds[value][0]); first()
      }}>
        {Object.entries(currencies).map(([id, currency]) => <option key={id} value={id}>{id.toUpperCase()} / {currency}</option>)}
      </select>}
      {mode === 'budget' && <select aria-label={t.max} value={budget} onChange={event => { setBudget(Number(event.target.value)); first() }}>
        {thresholds[market].map(price => <option key={price} value={price}>{money(price * 100, currencies[market], locale)}</option>)}
      </select>}
    </div>
    <div aria-live="polite">
      {current?.list ? current.list.items.length ? <ol className={styles.rows} start={page * 15 + 1}>{current.list.items.map((row, index) => {
        const amount = row.quote?.amounts
        const score = mode === 'latest' ? row.latest : mode === 'peak_30d' ? row.observed_peak_30d : row.observed_average_30d
        return <li key={row.public_id}><GameCard game={{ ...row, editorial_tags: [] }} rank={page * 15 + index + 1} shape="row" locale={locale} region={region}
          value={kind === 'players' && score !== undefined ? number.format(score) : amount && <span className={styles.price}>
            {mode === 'discount' && <><span className={styles.discount}>−{amount.discount_percent}%</span><del>{money(amount.initial, amount.currency, locale)}</del></>}
            <strong>{money(amount.final, amount.currency, locale)}</strong>
          </span>} /></li>
      })}</ol> : <p className={styles.status}>{t.empty}</p>
        : current ? <div className={styles.controls}><button type="button" onClick={() => setAttempt(n => n + 1)}>{t.retry}</button></div>
        : visible && <p className={styles.status}>{t.loading}</p>}
    </div>
    {kind === 'players' && (page > 0 || current?.list?.after) && <div className={styles.controls}>
      <button type="button" disabled={page === 0} onClick={() => setPage(page - 1)}>{t.previous}</button>
      <span>{page + 1} / 4</span>
      <button type="button" disabled={page === 3 || !current?.list?.after} onClick={() => {
        const cursor = current?.list?.after
        if (!cursor) return
        setCursors([...cursors.slice(0, page + 1), cursor]); setPage(page + 1)
      }}>{t.next}</button>
    </div>}
  </section>
}
