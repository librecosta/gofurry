import { SelectedConditions } from '../catalog/directory-tags'
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type FormEvent } from 'react'
import { useNavigate, useRouterState } from '@tanstack/react-router'
import { usePreferences } from '../preferences'
import { useAdDelivery } from '../advertising/delivery'
import { Placement } from '../advertising/placement'
import community from '../main/community/community.module.scss'
import { DirectoryFilterHeader } from '../catalog/directory-filter-header'
import { useDirectoryHistory, useDirectoryPages, useDirectoryRefresh } from '../catalog/use-directory-pages'
import { Button } from '../main/ui/actions'
import { FilterChip } from '../main/ui/choices'
import { EmptyState, Skeleton } from '../main/ui/feedback'
import { SearchField } from '../main/ui/fields'
import { SelectField } from '../main/ui/picker-fields'
import { useToast } from '../main/ui/toast'
import { decodeGameDirectory } from './contracts'
import { criteriaQuery, directoryPageSize, sorts, type Criteria, type Directory, type Game } from './data'
import { activeDirectoryFilters, clearDirectoryFilters, directoryLabels, GameDirectoryFilterDialog, GameDirectoryFilters } from './directory-filters'
import { GameCard } from './game-card'
import type { Page } from './load'
import { text } from './messages'
import styles from './directory.module.scss'

function cardPresentation(game: Game, sort?: string) {
  if (game.release_state === 'upcoming' && game.release && !['tba', 'unknown'].includes(game.release.precision)) return 'upcoming'
  if (sort === 'release_desc' && game.release_state === 'released' && game.release?.day) return 'released'
  if (sort === 'heat_7d' && game.heat_score !== undefined) return 'trending'
  if (sort === 'updated_desc' && game.last_update) return 'updated'
}

export function GamesDirectory({ page, data: initial }: { page: Page; data: Directory }) {
  const { locale, path, criteria } = page
  const content = text[locale]
  const m = directoryLabels[locale]
  const { contentPreference, store = 'auto' } = usePreferences()
  const navigate = useNavigate()
  const notify = useToast()
  const changing = useRouterState({ select: state => state.isLoading })
  const [query, setQuery] = useState(criteria.q ?? '')
  const [composing, setComposing] = useState(false)
  const [pending, setPending] = useState<Criteria>()
  const debounce = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)
  const submitted = useRef<{ criteria: Criteria; query: string; scroll: boolean }>(undefined)
  const resultsStart = useRef<HTMLDivElement>(null)
  const key = criteriaQuery(criteria)
  const requestPage = useCallback(async (after: string | undefined, signal: AbortSignal) => {
    const params = new URLSearchParams(criteriaQuery({ ...criteria, after }))
    params.set('locale', locale)
    params.set('limit', String(directoryPageSize))
    const response = await fetch('/api/v1/games/directory?' + params, { signal, redirect: 'error', credentials: 'same-origin' })
    if (response.status === 400) return 'stale' as const
    if (!response.ok || response.headers.get('x-gofurry-content-mode') !== contentPreference) throw new Error()
    return decodeGameDirectory(await response.json())
  }, [criteria, locale, contentPreference])
  const { data, refreshing, refresh } = useDirectoryRefresh(initial, async signal => {
    const batch = await requestPage(undefined, signal)
    if (batch === 'stale') throw new Error()
    return batch
  })
  const first = useMemo(() => ({ items: data.items, next: data.after }), [data])
  const load = useCallback(async (after: string, signal: AbortSignal) => {
    const batch = await requestPage(after, signal)
    if (batch === 'stale') return batch
    return { items: batch.items, next: batch.after }
  }, [requestPage])
  const canAppend = !changing && !refreshing && !composing && query.trim() === (criteria.q ?? '')
  const listing = useDirectoryPages({ data: first, scope: contentPreference + ':' + store + ':' + path + key, canAppend, detailLink: '[data-game-id] a', load })

  useLayoutEffect(() => {
    if (submitted.current?.query === key) {
      if (submitted.current.scroll) resultsStart.current?.scrollIntoView({ block: 'start', behavior: 'instant' })
    } else {
      clearTimeout(debounce.current)
      setQuery(criteria.q ?? '')
    }
    submitted.current = undefined
    setPending(undefined)
  }, [criteria.q, key])
  useDirectoryHistory(() => {
    clearTimeout(debounce.current)
    submitted.current = undefined
    setPending(undefined)
    setQuery(criteria.q ?? '')
  })
  useEffect(() => () => clearTimeout(debounce.current), [])

  function commit(patch: Partial<Criteria>, keyword = query) {
    clearTimeout(debounce.current)
    const next = { ...(submitted.current?.criteria ?? criteria), ...patch, q: keyword.trim(), after: undefined }
    const queryString = criteriaQuery(next)
    setQuery(next.q)
    if (queryString === key && !submitted.current) return
    listing.cancel()
    submitted.current = queryString === key ? undefined : { criteria: next, query: queryString, scroll: (resultsStart.current?.getBoundingClientRect().bottom ?? 0) < 0 }
    setPending(queryString === key ? undefined : next)
    void navigate({ href: path + queryString, resetScroll: false })
  }

  function search(value: string) {
    clearTimeout(debounce.current)
    listing.cancel()
    setQuery(value)
    debounce.current = setTimeout(() => commit({}, value), 300)
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!composing) commit({})
  }

  async function refreshResults() {
    listing.cancel()
    if (await refresh() === 'failed') {
      notify({ title: locale === 'zh' ? '暂时无法刷新游戏目录' : 'Could not refresh the game directory', tone: 'danger' })
    }
  }

  const filters = pending ?? criteria
  const chips = activeDirectoryFilters(filters, data.taxonomy, locale, store)
  const reset = () => commit(clearDirectoryFilters())
  const ads = useAdDelivery(locale, 'games.directory')
  const sortOptions = sorts.map(value => ({ value, label: value === 'updated_desc' || value === 'discount_desc' ? m[value] : content[value] }))
  const selectedSort = criteria.sort ?? 'added_desc'
  return <div className={styles.directory}>
    <div className={styles.title + ' ' + community.head}>
      <h1>{content.directory}</h1>
      <a href={(locale === 'zh' ? '/zh' : '') + '/submit?kind=game'}>
        {locale === 'zh' ? '推荐游戏' : 'Submit a game'}
      </a>
    </div>
    <aside className={styles.sidebar} aria-label={m.filters}>
      <div className={styles.advertisement} data-directory-ad>
        <Placement items={ads} placement="games.directory" format="compact" tablet locale={locale} />
      </div>
      <div className={styles.sticky}>
        <DirectoryFilterHeader locale={locale} active={chips.length > 0} onReset={reset} />
        <GameDirectoryFilters value={filters} taxonomy={data.taxonomy} locale={locale} onChange={commit} />
      </div>
    </aside>
    <form role="search" action={path} onSubmit={submit} className={styles.search}>
      {[...new URLSearchParams(criteriaQuery({ ...criteria, q: undefined, after: undefined }))].map(([name, value]) =>
        <input key={name} type="hidden" name={name} value={value} />)}
      <SearchField label={content.search} placeholder={m.searchHint} value={query} name="q" maxLength={100} autoComplete="off" hideLabel
        onValueChange={search} clearLabel={locale === 'zh' ? '清除搜索' : 'Clear search'}
        onCompositionStart={() => { setComposing(true); clearTimeout(debounce.current); listing.cancel() }}
        onCompositionEnd={() => setComposing(false)} />
    </form>
    <section className={styles.results} aria-label={content.directory}>
      <div ref={resultsStart} className={styles.resultsHeader}>
        <div className={styles.filterTrigger}>
          <GameDirectoryFilterDialog value={filters} taxonomy={data.taxonomy} locale={locale} onApply={commit} />
        </div>
        <p className={styles.resultCount} aria-live="polite">{m.count(data.total)}</p>
        <div className={styles.sort}>
          <span aria-hidden>{content.order}</span>
          <SelectField label={content.order} hideLabel size="compact" options={sortOptions} value={filters.sort ?? 'added_desc'}
            onValueChange={sort => { if (sort) commit({ sort }) }} />
        </div>
      </div>
      {chips.length > 0 && <div className={styles.selected}>
        <SelectedConditions locale={locale}>
          {chips.map(chip => <FilterChip key={chip.key} label={chip.label} palette={chip.palette} removeLabel={m.remove(chip.label)} onRemove={() => commit(chip.remove)} />)}
        </SelectedConditions>
        <Button variant="ghost" size="compact" onClick={reset}>{m.clear}</Button>
      </div>}
      <div aria-busy={listing.loading || changing || refreshing} onClickCapture={listing.rememberPosition}>
        {listing.results.length ? <div className={styles.grid}>{listing.results.map(game => <article key={game.public_id} data-game-id={game.public_id}>
          <GameCard game={game} locale={locale} presentation={cardPresentation(game, selectedSort)} />
        </article>)}</div> : <EmptyState heading="h3" title={content.emptyGames} />}
        {listing.showSkeleton && <div className={styles.skeletonRow} aria-hidden>{[0, 1, 2, 3].map(index => <div key={index} className={styles.skeleton}>
          <Skeleton className={styles.coverSkeleton} /><Skeleton className={styles.titleSkeleton} /><Skeleton className={styles.metaSkeleton} />
        </div>)}</div>}
      </div>
      {criteria.after && <Button variant="secondary" size="compact" onClick={() => commit({})}>{content.first}</Button>}
      {listing.next && <div ref={listing.sentinel} className={styles.sentinel} aria-hidden />}
      {listing.issue && <div className={styles.pageStatus}>
        <p role="status">{listing.issue === 'stale' ? m.stale : m.loadFailed}</p>
        {listing.issue === 'stale' ? <Button size="compact" variant="secondary" disabled={refreshing} onClick={() => void refreshResults()}>{m.refresh}</Button>
          : <Button size="compact" variant="secondary" onClick={listing.loadMore}>{content.retry}</Button>}
      </div>}
      <span className={styles.status} role="status">{listing.loading ? m.loading : ''}</span>
    </section>
  </div>
}
