import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type FormEvent } from 'react'
import { useNavigate, useRouter, useRouterState } from '@tanstack/react-router'
import { useDirectoryPages, useDirectoryRefresh } from '../catalog/use-directory-pages'
import { Button } from '../main/ui/actions'
import { EmptyState, ErrorState, Skeleton } from '../main/ui/feedback'
import { SearchField } from '../main/ui/fields'
import { SelectField } from '../main/ui/picker-fields'
import { useToast } from '../main/ui/toast'
import { usePreferences } from '../preferences'
import { CollectionCard } from './collection-card'
import { decodeCollectionList } from './contracts'
import { collectionSorts, criteriaQuery, type CollectionList, type Criteria } from './data'
import type { Page } from './load'
import { text } from './messages'
import grid from './collection-grid.module.scss'
import styles from './collections.module.scss'

const emptyList: CollectionList = { items: [], total: 0 }
const labels = {
  en: {
    search: 'Search collections or games', clear: 'Clear search',
    published_desc: 'Recently published', members_desc: 'Most games', members_asc: 'Fewest games', name_asc: 'Name A–Z', name_desc: 'Name Z–A',
    empty: 'No collections have been published yet.', noMatches: 'No collections match your search.',
    unavailable: 'Could not load collections.', invalid: 'This search or page link is invalid.',
    loadFailed: 'Could not load more collections.', stale: 'The list has changed.',
    refresh: 'Refresh collections', refreshFailed: 'Could not refresh collections.', loading: 'Loading collections…',
  },
  zh: {
    search: '搜索合集或游戏', clear: '清除搜索',
    published_desc: '最新发布', members_desc: '作品数最多', members_asc: '作品数最少', name_asc: '名称升序', name_desc: '名称降序',
    empty: '暂无已发布合集。', noMatches: '没有找到匹配的合集。',
    unavailable: '暂时无法加载游戏合集。', invalid: '搜索条件或分页链接无效。',
    loadFailed: '无法加载更多合集。', stale: '合集列表已更新。',
    refresh: '刷新合集', refreshFailed: '无法刷新合集。', loading: '正在加载合集…',
  },
}

function LoadingCards() {
  return <div className={grid.grid + ' ' + grid.skeletonRow} aria-hidden="true">
    {[0, 1, 2, 3].map(index => <div key={index} className={styles.skeleton}>
      <Skeleton className={styles.artworkSkeleton} />
      <div className={styles.headingSkeleton}><Skeleton /><Skeleton /></div>
      <Skeleton className={styles.summarySkeleton} />
    </div>)}
  </div>
}

export function CollectionsPage({ page }: { page: Page }) {
  const { locale, region, path, criteria } = page
  const m = labels[locale]
  const copy = text[locale]
  const { contentPreference } = usePreferences()
  const matchingMode = page.state !== 'ready' || page.contentMode === contentPreference
  const initial = matchingMode && page.state === 'ready' && 'items' in page.data && !('taxonomy' in page.data) ? page.data : emptyList
  const navigate = useNavigate()
  const router = useRouter()
  const notify = useToast()
  const changing = useRouterState({ select: state => state.isLoading })
  const [query, setQuery] = useState(criteria.q ?? '')
  const [composing, setComposing] = useState(false)
  const [pending, setPending] = useState<Criteria>()
  const debounce = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)
  const submitted = useRef<{ criteria: Criteria; query: string }>(undefined)
  const key = criteriaQuery(criteria)

  const requestPage = useCallback(async (after: string | undefined, signal: AbortSignal) => {
    const params = new URLSearchParams(criteriaQuery({ q: criteria.q, sort: criteria.sort, after }))
    params.set('locale', locale)
    const response = await fetch('/api/v1/games/collections?' + params, { signal, redirect: 'error', credentials: 'same-origin' })
    if (response.status === 400) return 'stale' as const
    if (!response.ok || response.headers.get('x-gofurry-region') !== region ||
        response.headers.get('x-gofurry-content-mode') !== contentPreference) throw new Error()
    return decodeCollectionList(await response.json())
  }, [criteria.q, criteria.sort, locale, region, contentPreference])
  const { data, refreshing, refresh } = useDirectoryRefresh(initial, async signal => {
    const batch = await requestPage(undefined, signal)
    if (batch === 'stale') throw new Error()
    return batch
  })
  const first = useMemo(() => ({ items: data.items, next: data.after }), [data])
  const load = useCallback(async (after: string, signal: AbortSignal) => {
    const batch = await requestPage(after, signal)
    return batch === 'stale' ? batch : { items: batch.items, next: batch.after }
  }, [requestPage])
  const listing = useDirectoryPages({
    data: first, scope: region + ':' + contentPreference + ':' + path + key, load,
    canAppend: matchingMode && !changing && !refreshing && !pending && !composing && query.trim() === (criteria.q ?? ''),
    detailLink: 'article a',
  })

  useLayoutEffect(() => {
    if (submitted.current?.query !== page.query) {
      clearTimeout(debounce.current)
      setQuery(criteria.q ?? '')
    }
    submitted.current = undefined
    setPending(undefined)
  }, [criteria.q, page.query])
  useEffect(() => () => clearTimeout(debounce.current), [])

  function commit(keyword: string, sort = submitted.current?.criteria.sort ?? criteria.sort) {
    clearTimeout(debounce.current)
    const next = { q: keyword.trim(), sort }
    const target = criteriaQuery(next)
    setQuery(next.q)
    if (target === page.query && !submitted.current) return
    listing.cancel()
    const submission = { criteria: next, query: target }
    submitted.current = submission
    setPending(next)
    const navigation = navigate({ href: path + target })
    if (target === page.query) {
      // Returning to the already rendered URL produces no loader change to clear pending state.
      const finish = () => {
        if (submitted.current !== submission) return
        submitted.current = undefined
        setPending(undefined)
      }
      void navigation.then(finish, finish)
    }
  }

  function search(value: string) {
    if (!value) return commit('')
    clearTimeout(debounce.current)
    listing.cancel()
    setQuery(value)
    debounce.current = setTimeout(() => commit(value), 300)
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!composing) commit(query)
  }

  async function refreshResults() {
    if (criteria.after) return commit(criteria.q ?? '')
    listing.cancel()
    if (await refresh() === 'failed') notify({ title: m.refreshFailed, tone: 'danger' })
  }

  const selectedSort = pending?.sort ?? criteria.sort ?? 'published_desc'
  const options = collectionSorts.map(value => ({ value, label: m[value] }))
  const total = new Intl.NumberFormat(locale).format(data.total)
  const count = locale === 'zh' ? '共 ' + total + ' 个合集' : total + (data.total === 1 ? ' collection' : ' collections')
  const invalid = page.state === 'invalid'
  const busy = listing.loading || changing || refreshing || !matchingMode

  return <div className={styles.page}>
    <h1 className={styles.title} id="collections-title">{copy.collections}</h1>
    <div className={styles.toolbar}>
      <form className={styles.search} role="search" action={path} onSubmit={submit}>
        {criteria.sort && criteria.sort !== 'published_desc' && <input type="hidden" name="sort" value={criteria.sort} />}
        <SearchField label={m.search} placeholder={m.search} clearLabel={m.clear} hideLabel name="q"
          value={query} onValueChange={search} maxLength={100} autoComplete="off"
          onCompositionStart={() => { setComposing(true); clearTimeout(debounce.current); listing.cancel() }}
          onCompositionEnd={() => setComposing(false)} />
      </form>
      <div className={styles.tools}>
        {page.state === 'ready' && matchingMode && <p className={styles.count} aria-live="polite">{count}</p>}
        <SelectField label={copy.order} hideLabel size="compact" options={options} value={selectedSort}
          onValueChange={sort => { if (sort && !composing) commit(query, sort) }} />
      </div>
    </div>
    <section className={grid.container} aria-labelledby="collections-title" aria-busy={busy}>
      {!matchingMode ? <LoadingCards />
        : page.state !== 'ready' ? <ErrorState title={invalid ? m.invalid : m.unavailable}
          action={<Button variant="secondary" size="compact" disabled={changing}
            onClick={() => invalid ? commit(criteria.q ?? '') : void router.invalidate()}>{invalid ? m.refresh : copy.retry}</Button>} />
        : listing.results.length ? <div className={grid.grid} onClickCapture={listing.rememberPosition}>
          {listing.results.map(collection => <article key={collection.public_id}>
            <CollectionCard collection={collection} locale={locale} region={region} />
          </article>)}
        </div> : <EmptyState title={criteria.q ? m.noMatches : m.empty}
          action={criteria.q && <Button variant="secondary" size="compact" onClick={() => commit('')}>{m.clear}</Button>} />}
      {matchingMode && listing.showSkeleton && <LoadingCards />}
      {matchingMode && listing.next && <div ref={listing.sentinel} className={styles.sentinel} aria-hidden="true" />}
      {matchingMode && listing.issue && <div className={styles.pageStatus}>
        <p role="status">{listing.issue === 'stale' ? m.stale : m.loadFailed}</p>
        {listing.issue === 'stale' ? <Button variant="secondary" size="compact" disabled={refreshing}
          onClick={() => void refreshResults()}>{m.refresh}</Button>
          : <Button variant="secondary" size="compact" onClick={listing.loadMore}>{copy.retry}</Button>}
      </div>}
    </section>
    <span className={styles.status} role="status">{busy ? m.loading : ''}</span>
  </div>
}
