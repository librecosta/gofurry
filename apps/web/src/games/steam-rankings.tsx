import { useEffect, useId, useRef, useState } from 'react'
import type { Locale } from '../locale-path'
import { Button } from '../main/ui/actions'
import { ArrowDownIcon } from '@phosphor-icons/react/dist/ssr/ArrowDown'
import { ArrowUpIcon } from '@phosphor-icons/react/dist/ssr/ArrowUp'
import { Link } from '@tanstack/react-router'
import { entityPath } from '../catalog/public-path'
import { MediaFrame } from '../main/ui/media-frame'
import { SectionHeader } from '../main/ui/editorial'
import { Pagination } from '../main/ui/navigation'
import { SelectField } from '../main/ui/picker-fields'
import { displayCopy, mediaURL } from './data'
import type { GameCardSummary, Game } from './data'
import { money } from './profile-data'
import { useStoreRegion } from '../preferences'
import { MarketField, type PageMarket } from './page-market'
import { priceMarkets, budgets, countries, type Country } from './markets'
import styles from './steam-rankings.module.scss'

export type SteamRank = Omit<GameCardSummary, 'editorial_tags'> & {
  latest_observed_at?: string; latest?: number; observed_peak_24h?: number; observed_average_30d?: number
  quote?: Game['price_summary']
}
type Results = { items: SteamRank[]; after?: string }
export type RankingRead = (kind: 'players' | 'market', query: URLSearchParams, signal: AbortSignal) => Promise<Results>

const pageSize = 15
const maxPages = 4
const playerModes = ['latest', 'peak_24h', 'average_30d'] as const
type Sort = typeof playerModes[number] | 'discount' | 'price' | 'budget'
const copy = {
  en: { title: 'Steam Rankings', players: 'Players', market: 'Market', latest: 'Latest sample', peak_24h: '24-hour peak',
    average_30d: '30-day average', game: 'Game', discount: 'Discount', original: 'Original', price: 'Current', budget: 'Budget', high: 'Highest price', empty: 'No qualifying Steam data.',
    loading: 'Loading…', retry: 'Retry', previous: 'Previous page', next: 'Next page', max: 'Price range', currency: 'Store market' },
  zh: { title: 'Steam 排行', players: '玩家人数', market: '市场', latest: '最新采样', peak_24h: '24 小时峰值',
    average_30d: '30 日平均', game: '游戏', discount: '折扣', original: '原价', price: '现价', budget: '低价', high: '高价', empty: '暂无符合条件的 Steam 数据。',
    loading: '加载中…', retry: '重试', previous: '上一页', next: '下一页', max: '价格区间', currency: '商店市场' },
}

const readRankings: RankingRead = async (kind, query, signal) => {
  const response = await fetch('/api/v1/games/rankings/' + kind + '?' + query, { signal })
  if (!response.ok) throw new Error('Rankings unavailable')
  return await response.json() as Results
}

export function SteamRankings({ locale, selection, read = readRankings }: { locale: Locale; selection?: PageMarket; read?: RankingRead }) {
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
      <Ranking key={locale + region} locale={locale} visible={visible} kind="market" selection={selection} read={read} />
    </div>
  </section>
}

function Ranking({ locale, visible, kind, read, selection }: {
  locale: Locale; visible: boolean; kind: 'players' | 'market'; read: RankingRead; selection?: PageMarket
}) {
  const t = copy[locale]
  const [mode, setMode] = useState<Sort>(kind === 'players' ? 'latest' : 'discount')
  const region = useStoreRegion()
  const [sample, change] = useState<Country>()
  const choice = selection ?? { selected: sample, change }
  const market = priceMarkets(locale, region, choice.selected)[0]
  const [previousMarket, remember] = useState(market)
  const thresholds = budgets[countries[market]]
  const [budget, setBudget] = useState(thresholds[0])
  const [cursors, setCursors] = useState([''])
  const [page, setPage] = useState(0)
  const [attempt, setAttempt] = useState(0)
  const [result, setResult] = useState<{ key: string; page: number; list?: Results }>()
  if (previousMarket !== market) {
    remember(market)
    setBudget(thresholds[0])
    first()
  }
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
      if (!controller.signal.aborted) setResult({ key, page, list })
    }).catch(() => { if (!controller.signal.aborted) setResult({ key, page }) })
    return () => controller.abort()
  }, [visible, key, kind, params, page, read])

  function first() { setResult(undefined); setPage(0); setCursors(['']) }
  const current = result?.key === key ? result : undefined
  const pending = visible && !current
  const rows = result?.list?.items ?? []
  const number = new Intl.NumberFormat(locale === 'zh' ? 'zh-CN' : 'en-US', { maximumFractionDigits: 2 })

  const value = (n?: number) => n == null ? '—' : number.format(n)

  function changePage(next: number) {
    const cursor = current?.list?.after
    const index = next - 1
    if (index < 0 || index >= maxPages || (index > page && !cursor)) return
    if (index > page && cursor) setCursors(old => [...old.slice(0, page + 1), cursor])
    setPage(index)
  }

  function sortHeader(column: Exclude<Sort, 'budget'>) {
    const active = mode === column || (column === 'price' && mode === 'budget')
    const ascending = active && mode === 'budget'
    const target = column === 'price' && mode === 'price' ? 'budget' : column
    const Arrow = ascending ? ArrowUpIcon : ArrowDownIcon
    return <th scope="col" aria-sort={active ? ascending ? 'ascending' : 'descending' : undefined} key={column}>
      <button type="button" title={column === 'price' ? target === 'budget' ? t.budget : t.high : undefined}
        onClick={() => { if (target !== mode) { setMode(target); first() } }}>
        <Arrow aria-hidden="true" weight="bold" size={13} />{t[column]}
      </button>
    </th>
  }

  return <section className={styles.ranking} aria-label={t[kind]}>
    <div className={styles.header}>
      <SectionHeader title={t[kind]} variant="compact" as="h3" />
      {kind === 'market' && <div className={styles.controls}>
        <MarketField label={t.currency} locale={locale} market={market} selection={choice} />
        {mode === 'budget' && <SelectField label={t.max} hideLabel size="compact" value={String(budget)}
          options={thresholds.map((price, i) => {
            const display = (value: number) => money(value * 100, countries[market], locale, 'symbol').replace(/\.00$/, '')
            const label = i ? display(thresholds[i - 1]) + ' – ' + display(price)
              : display(price) + (locale === 'zh' ? ' 及以下' : ' or less')
            return { value: String(price), label }
          })}
          onValueChange={value => { if (value && Number(value) !== budget) { setBudget(Number(value)); first() } }} />}
      </div>}
    </div>
    <div className={styles.scroll} role="group" aria-label={t[kind]} tabIndex={0}>
      <table aria-label={t[kind]}>
        <thead><tr>
          <th scope="col">{t.game}</th>
          {kind === 'players' ? playerModes.map(sortHeader) : <>
            {sortHeader('discount')}<th scope="col">{t.original}</th>{sortHeader('price')}
          </>}
        </tr></thead>
        <tbody aria-busy={pending} inert={pending}>
          {rows.map(row => {
            const name = displayCopy(row, locale)
            const cover = mediaURL(row.cover?.thumbnail_url) ?? mediaURL(row.cover?.full_url)
            const amount = row.quote?.amounts
            const discounted = amount && amount.discount_percent > 0 && amount.initial > amount.final
            const original = amount && money(amount.initial, amount.currency, locale, 'symbol')
            return <tr key={row.public_id}>
              <th scope="row">
                <Link to={entityPath('games', row.public_id, row.slug, locale)} preload={false} aria-label={name.name} title={name.name}>
                  <MediaFrame ratio="game" src={cover} alt="" loading="lazy"
                    emptyLabel={locale === 'zh' ? '暂无封面' : 'No cover'} errorLabel={locale === 'zh' ? '封面不可用' : 'Cover unavailable'} />
                  <span lang={name.locale}>{name.name}</span>
                </Link>
              </th>
              {kind === 'players' ? <>
                <td title={row.latest_observed_at} data-active={mode === 'latest'}>{value(row.latest)}</td>
                <td data-active={mode === 'peak_24h'}>{value(row.observed_peak_24h)}</td>
                <td data-active={mode === 'average_30d'}>{value(row.observed_average_30d)}</td>
              </> : <>
                <td className={styles.discount}>{discounted ? '−' + amount.discount_percent + '%' : '—'}</td>
                <td className={styles.original}>{discounted ? <del>{original}</del> : original ?? '—'}</td>
                <td data-active={mode !== 'discount'}>{amount ? money(amount.final, amount.currency, locale, 'symbol') : '—'}</td>
              </>}
            </tr>
          })}
        </tbody>
      </table>
    </div>
    {!rows.length && visible && <div className={styles.status} role="status" aria-busy={pending}>
      {current?.list ? t.empty : current
        ? <Button variant="secondary" size="compact" onClick={() => setAttempt(n => n + 1)}>{t.retry}</Button>
        : t.loading}
    </div>}
    {result && (result.page > 0 || result.list?.after) && <Pagination variant="compact" page={result.page + 1}
      pageCount={result.list && !result.list.after ? result.page + 1 : maxPages} label={t[kind]} previousLabel={t.previous}
      nextLabel={t.next} disabled={!current?.list} onPageChange={changePage} />}
  </section>
}
