import { useEffect, useState, type ReactNode } from 'react'
import { CaretDownIcon } from '@phosphor-icons/react/dist/ssr/CaretDown'
import { SlidersHorizontalIcon } from '@phosphor-icons/react/dist/ssr/SlidersHorizontal'
import { directoryFilterCopy } from '../catalog/directory-filter-header'
import { Button } from '../main/ui/actions'
import { FilterChip, SegmentedControl } from '../main/ui/choices'
import { Dialog, DialogClose } from '../main/ui/dialogs'
import { TextField } from '../main/ui/fields'
import { MarketField } from './page-market'
import { LanguageFilters } from '../navigation/directory-filters'
import { siteLanguageLimit, siteLanguageName } from '../navigation/site-language'
import type { Locale } from '../locale-path'
import { dateFilters, stores, systems, type Criteria, type TaxonomyGroup } from './data'
import { DraftSummary, RatingFilter, TagFilters, roleOf, moveTag, tagLabel } from '../catalog/directory-tags'
import { text } from './messages'
import { money } from './profile-data'
import { useStoreRegion } from '../preferences'
import { priceMarkets, type StoreRegion, marketOptions as markets } from './markets'
import styles from './directory.module.scss'

export const directoryLabels = {
  en: { ...directoryFilterCopy.en, close: 'Close', cancel: 'Cancel', apply: 'Apply filters',
    searchHint: 'Title, developer, Steam AppID or store URL', count: (n: number) => `${n.toLocaleString('en')} ${n === 1 ? 'game' : 'games'}`,
    business: 'Release, platforms and price', dates: 'Release dates', released: 'Actual release', playable: 'First seen playable', planned: 'Planned release',
    from: 'From', to: 'To', low: 'Minimum', high: 'Maximum', invalidRange: 'Enter a valid range.', market: 'Market',
    loading: 'Loading games…', loadFailed: 'More games could not be loaded.', stale: 'The results changed. Refresh to continue.', refresh: 'Refresh',
    remove: (label: string) => 'Remove ' + label, updated_desc: 'Recently updated', discount_desc: 'Biggest discount' },
  zh: { ...directoryFilterCopy.zh, close: '关闭', cancel: '取消', apply: '应用筛选',
    searchHint: '搜索名称、开发商、Steam AppID 或发行地址', count: (n: number) => `共 ${n.toLocaleString('zh-CN')} 款游戏`,
    business: '发行、平台与价格', dates: '发行日期', released: '实际发行', playable: '首次观测可玩', planned: '计划发行',
    from: '起始日期', to: '截止日期', low: '最低价', high: '最高价', invalidRange: '请输入有效的范围。', market: '市场',
    loading: '正在加载游戏…', loadFailed: '暂时无法加载更多游戏。', stale: '结果已更新，刷新后可继续浏览。', refresh: '刷新',
    remove: (label: string) => '移除' + label, updated_desc: '最近更新', discount_desc: '折扣力度' },
}

const listFields = ['system', 'store', 'language'] as const
const filterFields = ['genre', 'tag', 'tags', 'tags_all', 'tags_exclude', 'rating', ...listFields, 'phase', 'price', 'market', 'min_price', 'max_price', ...dateFilters] as const
const resetPatch: Partial<Criteria> = Object.fromEntries(filterFields.map(key => [key, undefined]))
export const clearDirectoryFilters = () => resetPatch
const codes = (value?: string) => value?.split(',').filter(Boolean) ?? []
const selectedTerms = (c: Criteria) => ({
  tags: [...new Set([...codes(c.genre), ...codes(c.tag), ...codes(c.tags)])],
  tags_all: codes(c.tags_all), tags_exclude: codes(c.tags_exclude),
})
const toggleCode = (selection: readonly string[], code: string) => (selection.includes(code) ? selection.filter(item => item !== code) : [...selection, code]).sort().join(',') || undefined
const marketFor = (locale: Locale, store: StoreRegion, selected?: string) => {
  const [code] = priceMarkets(locale, store, selected)
  return markets.find(option => option.value === code)!
}

function taxonomyPatch(terms: ReturnType<typeof selectedTerms>): Partial<Criteria> {
  return { genre: undefined, tag: undefined, tags: terms.tags.join(',') || undefined,
    tags_all: terms.tags_all.join(',') || undefined, tags_exclude: terms.tags_exclude.join(',') || undefined }
}

function FilterGroup({ label, children }: { label: string; children: ReactNode }) {
  return <fieldset className={styles.group}><legend>{label}</legend>{children}</fieldset>
}

function Disclosure({ title, count, initialOpen, children }: { title: string; count: number; initialOpen?: boolean; children: ReactNode }) {
  const [openOnMount] = useState(initialOpen)
  return <details className={styles.disclosure} open={openOnMount || undefined}>
    <summary>{title}{count > 0 && <span className={styles.badge}>{count}</span>}<CaretDownIcon aria-hidden /></summary>
    <div className={styles.disclosureBody}>{children}</div>
  </details>
}

type FilterProps = { value: Criteria; taxonomy: TaxonomyGroup[]; locale: Locale; onChange: (patch: Partial<Criteria>) => void }

export function GameDirectoryFilters({ value, taxonomy, locale, onChange }: FilterProps) {
  const copy = text[locale]
  const m = directoryLabels[locale]
  const terms = selectedTerms(value)
  const datesCount = dateFilters.filter(key => value[key]).length
  const businessCount = listFields.reduce((n, key) => n + codes(value[key]).length, 0) +
    Number(!!value.phase) + Number(!!value.price) + Number(!!(value.min_price || value.max_price)) + Number(!!value.market)
  const languages = codes(value.language)
  return <div className={styles.filterGroups}>
    <RatingFilter locale={locale} value={value.rating} onChange={rating => onChange({ rating })} />
    <TagFilters groups={taxonomy} locale={locale} value={terms} onChange={next => onChange(taxonomyPatch(next))}
      disclosure={props => <Disclosure {...props} />} />
    <Disclosure title={m.business} count={businessCount} initialOpen={businessCount > 0}>
      <FilterGroup label={copy.phase}><SegmentedControl label={copy.phase} value={value.phase ?? 'all'}
        choices={(['all', 'released', 'upcoming'] as const).map(key => ({ value: key, label: copy[key] }))}
        onChange={phase => onChange({ phase: phase === 'all' ? undefined : phase })} /></FilterGroup>
      {([['system', systems], ['store', stores]] as const).map(([key, registry]) => <FilterGroup key={key} label={copy[key]}>
        <div className={styles.chips}>{registry.map(code => <FilterChip key={code} label={copy[code]} selected={codes(value[key]).includes(code)}
          onSelect={() => onChange({ [key]: toggleCode(codes(value[key]), code) })} />)}</div>
      </FilterGroup>)}
      <LanguageFilters values={languages} locale={locale} toggle={code => {
        if (languages.includes(code) || languages.length < siteLanguageLimit) onChange({ language: toggleCode(languages, code) })
      }} />
      <PriceFilter value={value} locale={locale} onChange={onChange} />
    </Disclosure>
    <Disclosure title={m.dates} count={datesCount} initialOpen={datesCount > 0}>
      {(['released', 'playable', 'planned'] as const).map(kind => <FilterGroup label={m[kind]} key={kind}>
        <RangeFields lower={value[`${kind}_from`] ?? ''} upper={value[`${kind}_to`] ?? ''} locale={locale}
          label={m[kind]} date onCommit={(low, high) => onChange({ [`${kind}_from`]: low, [`${kind}_to`]: high })} />
      </FilterGroup>)}
    </Disclosure>
  </div>
}

function PriceFilter({ value, locale, onChange }: Pick<FilterProps, 'value' | 'locale' | 'onChange'>) {
  const m = directoryLabels[locale]
  const copy = text[locale]
  const market = marketFor(locale, useStoreRegion(), value.market)
  const amount = (minor?: string) => minor === undefined ? '' : String(Number(minor) / 100)
  return <FilterGroup label={copy.price}>
    <div className={styles.price}>
      <MarketField label={m.market} hideLabel={false} locale={locale} market={market.value}
        selection={{ selected: value.market ? market.value : undefined,
          change: market => onChange({ market, min_price: undefined, max_price: undefined }) }} />
      <SegmentedControl label={copy.price} value={value.price ?? 'all'}
        choices={(['all', 'free', 'discount'] as const).map(key => ({ value: key, label: copy[key] }))}
        onChange={price => onChange({ price: price === 'all' ? undefined : price })} />
      <RangeFields lower={amount(value.min_price)} upper={amount(value.max_price)} locale={locale} label={market.currency}
        onCommit={(min_price, max_price) => onChange({ min_price, max_price })} />
      <div className={styles.chips}>{market.caps.map(cap => <FilterChip key={cap}
        label={'≤ ' + money(cap * 100, market.currency, locale, 'symbol')}
        selected={value.max_price === String(cap * 100) && value.min_price === undefined}
        onSelect={() => onChange({ min_price: undefined, max_price: value.max_price === String(cap * 100) && value.min_price === undefined ? undefined : String(cap * 100) })} />)}</div>
    </div>
  </FilterGroup>
}

function RangeFields({ lower, upper, locale, date, label, onCommit }: {
  lower: string; upper: string; locale: Locale; date?: boolean; label: string; onCommit: (low?: string, high?: string) => void
}) {
  const m = directoryLabels[locale]
  const [range, setRange] = useState([lower, upper])
  const [error, setError] = useState(false)
  useEffect(() => { setRange([lower, upper]); setError(false) }, [lower, upper])
  function commit() {
    const [low, high] = range
    const valid = (raw: string) => !raw || (date ? /^\d{4}-\d{2}-\d{2}$/.test(raw) : /^\d{1,8}(?:\.\d{1,2})?$/.test(raw) && Number(raw) <= 10_000_000)
    const comparable = (raw: string) => {
      if (date) return Number(raw.replaceAll('-', ''))
      const [whole, fraction = ''] = raw.split('.')
      return Number(whole) * 100 + Number(fraction.padEnd(2, '0'))
    }
    if (!valid(low) || !valid(high) || low && high && comparable(low) > comparable(high)) {
      setError(true)
      return
    }
    setError(false)
    if (low === lower && high === upper) return
    const encode = (raw: string) => !raw ? undefined : date ? raw : String(comparable(raw))
    onCommit(encode(low), encode(high))
  }
  return <div className={styles.range} onBlur={event => {
    if (!event.currentTarget.contains(event.relatedTarget)) commit()
  }}>
    {(date ? [m.from, m.to] : [m.low, m.high]).map((name, index) => <TextField key={name} label={name} aria-label={label + ' · ' + name}
      size="compact" type={date ? 'date' : 'text'} inputMode={date ? undefined : 'decimal'}
      min={date ? '0001-01-01' : undefined} max={date ? '9999-12-31' : undefined} value={range[index]}
      onChange={event => { const raw = event.target.value; setRange(current => current.map((value, slot) => slot === index ? raw : value)) }}
      onKeyDown={event => { if (event.key === 'Enter') { event.preventDefault(); commit() } }} />)}
    {error && <p role="alert">{m.invalidRange}</p>}
  </div>
}

export function activeDirectoryFilters(value: Criteria, taxonomy: TaxonomyGroup[], locale: Locale, store: StoreRegion = 'auto') {
  const m = directoryLabels[locale]
  const copy = text[locale]
  const terms = selectedTerms(value)
  const market = marketFor(locale, store, value.market)
  const chips = taxonomy.flatMap(group => group.terms.flatMap(term => {
    const role = roleOf(terms, term.code)
    return role ? [{ key: term.code, label: tagLabel(locale, role, term.name, group.name), palette: undefined,
      remove: taxonomyPatch(moveTag(terms, role, term.code)) }] : []
  }))
  for (const field of listFields) for (const code of codes(value[field])) {
    chips.push({ key: field + code, label: field === 'language' ? siteLanguageName(code, locale) : copy[code as keyof typeof copy],
      palette: undefined, remove: { [field]: toggleCode(codes(value[field]), code) } })
  }
  const scalar = (key: string, label: string, remove: Partial<Criteria>) => chips.push({ key, label, remove, palette: undefined })
  if (value.rating) scalar('rating', value.rating.toUpperCase(), { rating: undefined })
  if (value.phase) scalar('phase', copy[value.phase as 'released' | 'upcoming' | 'unknown'], { phase: undefined })
  if (value.price) scalar('price', copy[value.price as 'free' | 'discount'], { price: undefined })
  if (value.market) scalar('market', market.label, { market: undefined, min_price: undefined, max_price: undefined })
  if (value.min_price || value.max_price) {
    const min = value.min_price && money(Number(value.min_price), market.currency, locale, 'symbol')
    const max = value.max_price && money(Number(value.max_price), market.currency, locale, 'symbol')
    scalar('range', min && max ? `${min} – ${max}` : min ? `≥ ${min}` : `≤ ${max}`, { min_price: undefined, max_price: undefined })
  }
  for (const kind of ['released', 'playable', 'planned'] as const) {
    const from = value[`${kind}_from`], to = value[`${kind}_to`]
    if (from || to) scalar(kind, `${m[kind]} ${from && to ? `${from} – ${to}` : from ? `≥ ${from}` : `≤ ${to}`}`,
      { [`${kind}_from`]: undefined, [`${kind}_to`]: undefined })
  }
  return chips
}

export function GameDirectoryFilterDialog({ value, taxonomy, locale, onApply }: Omit<FilterProps, 'onChange'> & { onApply: (draft: Criteria) => void }) {
  const m = directoryLabels[locale]
  const [draft, setDraft] = useState(value)
  const count = activeDirectoryFilters(value, taxonomy, locale).length
  return <Dialog title={m.filters} closeLabel={m.close} placement="bottom" size="wide"
    trigger={<Button variant="secondary" size="compact" onClick={() => setDraft(value)}>
      <SlidersHorizontalIcon size={16} aria-hidden />{m.filters}{count ? ' (' + count + ')' : ''}
    </Button>}
    footer={<>
      <Button type="button" variant="ghost" size="compact" className={styles.dialogReset}
        disabled={!activeDirectoryFilters(draft, taxonomy, locale).length} onClick={() => setDraft(current => ({ ...current, ...resetPatch }))}>{m.reset}</Button>
      <DialogClose render={<Button variant="secondary" size="compact" />}>{m.cancel}</DialogClose>
      <DialogClose render={<Button size="compact" onClick={() => onApply(draft)} />}>{m.apply}</DialogClose>
    </>}>
    <DraftSummary locale={locale} labels={activeDirectoryFilters(draft, taxonomy, locale).map(item => item.label)} />
    <GameDirectoryFilters value={draft} taxonomy={taxonomy} locale={locale}
      onChange={patch => setDraft(current => ({ ...current, ...patch }))} />
  </Dialog>
}
