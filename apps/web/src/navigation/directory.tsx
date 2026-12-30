import { useCallback, useEffect, useLayoutEffect, useRef, useState, type FormEvent } from 'react'
import { useNavigate, useRouterState } from '@tanstack/react-router'
import { Placement } from '../advertising/placement'
import { usePreferences } from '../preferences'
import { useAdDelivery } from '../advertising/delivery'
import community from '../main/community/community.module.scss'
import { DirectoryFilterHeader } from '../catalog/directory-filter-header'
import { Button } from '../main/ui/actions'
import { FilterChip } from '../main/ui/choices'
import { EmptyState } from '../main/ui/feedback'
import { SearchField } from '../main/ui/fields'
import { SelectField } from '../main/ui/picker-fields'
import { useToast } from '../main/ui/toast'
import { apiQuery, criteriaParams, criteriaQuery, decodeDirectory, directoryPageSize, directorySort, emptyCriteria, normalizeCriteria, normalizeKeyword, sorts, type Criteria, type Directory } from './data'
import { DirectoryCard, DirectoryCardSkeleton } from './directory-card'
import { DirectoryFilterDialog, DirectoryFilters, directoryFilterCount, emptyDirectoryFilters, toggleFilter, type DirectoryFilterValues, type FilterDimension } from './directory-filters'
import { siteLanguageName } from './site-language'
import { siteQueryInputLimit } from '../main/search/query'
import { useDirectoryHistory, useDirectoryPages, useDirectoryRefresh } from '../catalog/use-directory-pages'
import { roles, SelectedConditions, tagLabel } from '../catalog/directory-tags'
import { categories, copy } from './messages'
import { operatingCopy } from './site-operating'
import type { OperatingFilter } from './contracts'
import type { Page } from './load'
import styles from './directory.module.scss'

export function DirectoryPage({ page, data: initial }: { page: Page; data: Directory }) {
  const { locale, path } = page
  const criteria = page.criteria ?? emptyCriteria
  const key = criteriaQuery(criteria)
  const m = copy[locale]
  const { contentPreference } = usePreferences()
  const navigate = useNavigate()
  const notify = useToast()
  const changing = useRouterState({ select: state => state.isLoading })
  const [query, setQuery] = useState(criteria.q)
  const [pending, setPending] = useState<Criteria>()
  const filters = pending ?? criteria
  const [composing, setComposing] = useState(false)
  const debounce = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)
  const submitted = useRef<{ key: string; scroll: boolean; criteria: Criteria }>(undefined)
  const resultsStart = useRef<HTMLDivElement>(null)
  const resultCount = useRef<HTMLParagraphElement>(null)
  const pageStatus = useRef<HTMLDivElement>(null)
  const load = useCallback(async (cursor: string | undefined, signal: AbortSignal) => {
    const response = await fetch('/api/v1/sites/directory?' + apiQuery({ ...criteria, sort: directorySort(criteria) }, locale, cursor, directoryPageSize), {
      signal, redirect: 'error', credentials: 'same-origin',
    })
    if (response.status === 400) return 'stale' as const
    if (!response.ok || response.headers.get('x-gofurry-content-mode') !== contentPreference) throw new Error()
    return decodeDirectory(await response.json(), directoryPageSize)
  }, [criteria, locale, contentPreference])
  const { data, refreshing, refresh } = useDirectoryRefresh(initial, async signal => {
    const batch = await load(undefined, signal)
    if (batch === 'stale') throw new Error()
    return batch
  })
  const canAppend = !changing && !refreshing && !composing && normalizeKeyword(query) === criteria.q
  const listing = useDirectoryPages({ data, scope: contentPreference + ':' + path + key, canAppend, detailLink: 'article[data-site-id] a', load })

  useLayoutEffect(() => {
    const intent = submitted.current
    if (intent?.key === key) {
      if (intent.scroll) resultsStart.current?.scrollIntoView({ block: 'start', behavior: 'instant' })
    } else {
      clearTimeout(debounce.current)
      setQuery(criteria.q)
    }
    setPending(undefined)
    submitted.current = undefined
  }, [key, criteria.q])
  useDirectoryHistory(() => {
    clearTimeout(debounce.current)
    submitted.current = undefined
    setPending(undefined)
    setQuery(criteria.q ?? '')
  })
  useEffect(() => () => clearTimeout(debounce.current), [])

  function scrollNeeded() {
    return (resultsStart.current?.getBoundingClientRect().bottom ?? 0) < 0
  }

  function commit(next: Criteria) {
    clearTimeout(debounce.current)
    const normalized = normalizeCriteria(next)
    const signature = criteriaQuery(normalized)
    setQuery(normalized.q)
    if (signature === key && !changing) return
    listing.cancel()
    setPending(signature === key ? undefined : normalized)
    submitted.current = { key: signature, criteria: normalized, scroll: scrollNeeded() }
    void navigate({ to: path, search: criteriaParams(normalized), resetScroll: false })
  }

  function search(value: string) {
    setQuery(value)
    listing.cancel()
    clearTimeout(debounce.current)
    debounce.current = setTimeout(() => commit({ ...(submitted.current?.criteria ?? criteria), q: value }), 300)
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!composing) commit({ ...(submitted.current?.criteria ?? criteria), q: query })
  }

  function toggle(dimension: FilterDimension, code: string) {
    commit(toggleFilter({ ...(submitted.current?.criteria ?? criteria), q: query }, dimension, code))
  }

  function applyFilters({ category, tags, tags_all, tags_exclude, rating, languages, operating_status }: DirectoryFilterValues) {
    commit({ ...(submitted.current?.criteria ?? criteria), q: query, category, tags, tags_all, tags_exclude, rating, languages, operating_status })
  }

  function changeOperating(operating_status?: OperatingFilter) {
    commit({ ...(submitted.current?.criteria ?? criteria), q: query, operating_status })
  }

  async function refreshResults() {
    listing.cancel()
    const scroll = scrollNeeded()
    const result = await refresh()
    if (result === 'failed') notify({ title: locale === 'zh' ? '暂时无法刷新网站目录' : 'Could not refresh the site directory', tone: 'danger' })
    if (result === 'loaded') {
      if (scroll) resultsStart.current?.scrollIntoView({ block: 'start', behavior: 'instant' })
      resultCount.current?.focus({ preventScroll: true })
    }
  }

  const chips = [
    ...filters.category.map(code => ({ dimension: 'category' as const, code, label: categories[code as keyof typeof categories][locale] })),
    ...roles.flatMap(dimension => filters[dimension].map(code => ({ dimension, code,
      label: tagLabel(locale, dimension, data.tag_registry.find(term => term.code === code)?.[locale] ?? code) }))),
    ...filters.languages.map(code => ({ dimension: 'languages' as const, code, label: siteLanguageName(code, locale) })),
  ]
  const order = sorts.filter(sort => sort !== 'relevance' || criteria.q).map(value => ({ value, label: m[value] }))
  const ctx = { locale, interactions: data.interactions, tags: data.tag_registry }
  const sort = data.effective_sort
  const ads = useAdDelivery(locale, 'sites.directory')
  const waiting = listing.loading || changing || refreshing
  const hasFilters = directoryFilterCount(filters) > 0
  const clearFilters = () => applyFilters(emptyDirectoryFilters)

  return <div className={styles.directory}>
    <div className={styles.title + ' ' + community.head}>
      <h1>{m.directory}</h1>
      <a href={(locale === 'zh' ? '/zh' : '') + '/submit?kind=site'}>
        {locale === 'zh' ? '推荐网站' : 'Submit a site'}
      </a>
    </div>
    <aside className={styles.sidebar} aria-label={m.filters}>
      <Placement items={ads} placement="sites.directory" format="compact" tablet locale={locale} />
      <div className={styles.stickyFilters}>
        <DirectoryFilterHeader locale={locale} active={hasFilters} onReset={clearFilters} />
        <DirectoryFilters onPatch={patch => applyFilters({ ...filters, ...patch })} filters={filters} tags={data.tag_registry} locale={locale} onToggle={toggle} onOperating={changeOperating} />
      </div>
    </aside>
    <form role="search" action={path} onSubmit={submit} className={styles.search}>
      {Object.entries(criteriaParams(criteria)).filter(([name, value]) => name !== 'q' && value).map(([name, value]) =>
        <input key={name} type="hidden" name={name} value={value} />)}
      <SearchField label={m.search} placeholder={m.placeholder} value={query} name="q" maxLength={siteQueryInputLimit} autoComplete="off" hideLabel
        clearLabel={m.clearSearch} onValueChange={search}
        onCompositionStart={() => { setComposing(true); clearTimeout(debounce.current); listing.cancel() }}
        onCompositionEnd={() => setComposing(false)} />
    </form>
    <section className={styles.results} aria-label={m.directory}>
      <div ref={resultsStart} className={styles.resultsHeader}>
        <div className={styles.filterTrigger}>
          <DirectoryFilterDialog filters={criteria} tags={data.tag_registry} locale={locale} onApply={applyFilters} />
        </div>
        <p ref={resultCount} tabIndex={-1} className={styles.resultCount} aria-live="polite">{m.results(data.total)}</p>
        <div className={styles.sort}>
          <span aria-hidden>{m.sort}</span>
          <SelectField label={m.sort} hideLabel size="compact" options={order} value={data.sort} onValueChange={value => {
            const next = sorts.find(sort => sort === value)
            if (next) commit({ ...(submitted.current?.criteria ?? criteria), q: query, sort: next })
          }} />
        </div>
      </div>
      {hasFilters && <div className={styles.selected}>
        <SelectedConditions locale={locale}>
          {chips.map(({ dimension, code, label }) => <FilterChip key={dimension + code} label={label} removeLabel={m.remove(label)}
            onRemove={() => toggle(dimension, code)} />)}
          {filters.rating && <FilterChip label={filters.rating.toUpperCase()} removeLabel={m.remove(filters.rating.toUpperCase())}
            onRemove={() => applyFilters({ ...filters, rating: undefined })} />}
          {filters.operating_status && <FilterChip label={operatingCopy[locale][filters.operating_status]}
            removeLabel={m.remove(operatingCopy[locale][filters.operating_status])} onRemove={() => changeOperating()} />}
        </SelectedConditions>
        <Button variant="ghost" size="compact" onClick={clearFilters}>{m.clear}</Button>
      </div>}
      {data.sort === 'heat_7d' && sort === 'published_desc' && <p className={styles.notice} role="status">{m.fallback}</p>}
      <div aria-busy={waiting} onClickCapture={listing.rememberPosition}>
        {listing.results.length ? <div className={styles.grid}>{listing.results.map(site =>
          <DirectoryCard key={site.public_id} site={site} ctx={ctx} sort={sort} />)}</div>
          : <EmptyState heading="h3" title={m.empty} description={m.emptyHint} />}
        {listing.showSkeleton && <div className={styles.skeletonRow} aria-hidden>
          {[0, 1, 2, 3].map(i => <DirectoryCardSkeleton key={i} showFact={sort === 'published_desc' || sort === 'heat_7d'} />)}
        </div>}
      </div>
      {listing.next && <div ref={listing.sentinel} className={styles.sentinel} aria-hidden />}
      <div ref={pageStatus} tabIndex={-1} className={styles.pageStatus}>
        {listing.issue && <>
          <p role="status">{listing.issue === 'stale' ? m.stale : m.pageError}</p>
          {listing.issue === 'stale'
            ? <Button size="compact" variant="secondary" onClick={() => void refreshResults()} disabled={waiting}>{m.refresh}</Button>
            : <Button size="compact" variant="secondary" onClick={() => {
              pageStatus.current?.focus({ preventScroll: true })
              listing.loadMore()
            }} disabled={!canAppend}>{m.retry}</Button>}
        </>}
      </div>
      <span className={styles.status} role="status">{listing.loading ? m.loading : ''}</span>
    </section>
  </div>
}
