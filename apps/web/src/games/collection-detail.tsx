import { useCallback, useMemo } from 'react'
import { createLink, useNavigate, useRouter, useRouterState } from '@tanstack/react-router'
import { ArrowLeftIcon } from '@phosphor-icons/react/dist/ssr/ArrowLeft'
import { useDirectoryPages } from '../catalog/use-directory-pages'
import { Button, ButtonLink } from '../main/ui/actions'
import { EmptyState, ErrorState, Skeleton } from '../main/ui/feedback'
import { Tabs } from '../main/ui/navigation'
import { usePreferences } from '../preferences'
import { CollectionTimeline } from './collection-timeline'
import { criteriaQuery, displayCopy, gamePath, timelinePhases } from './data'
import { GameCard } from './game-card'
import { readGamePage, type Page } from './load'
import { text } from './messages'
import styles from './collection-detail.module.scss'

const BackLink = createLink(ButtonLink)
const views = ['timeline', 'editorial'] as const
const labels = {
  en: { timeline: 'Timeline', editorial: 'Editorial', views: 'Collection view', loading: 'Loading collection…',
    empty: 'No games are available for this collection.', invalid: 'This collection link is invalid.', unavailable: 'Could not load this collection.',
    loadFailed: 'Could not load more games.', stale: 'This collection has changed.', refresh: 'Refresh collection' },
  zh: { timeline: '时间线', editorial: '策展视图', views: '合集视图', loading: '正在加载合集…',
    empty: '当前没有可显示的游戏。', invalid: '这个合集链接无效。', unavailable: '暂时无法加载这个合集。',
    loadFailed: '无法加载更多游戏。', stale: '这个合集已经更新。', refresh: '刷新合集' },
}

function CardSkeletons({ timeline }: { timeline: boolean }) {
  return <div className={timeline ? styles.timelineSkeletons : styles.editorialGrid} aria-hidden="true">
    {[0, 1, 2].map(index => <div key={index} className={styles.skeletonCard}>
      <Skeleton className={styles.skeletonCover} />
      <Skeleton className={styles.skeletonLine} />
      <Skeleton className={styles.skeletonShortLine} />
    </div>)}
  </div>
}

export function CollectionDetailPending() {
  const { locale } = usePreferences()
  return <div className={styles.page} role="status" aria-label={labels[locale].loading}>
    <div className={styles.headingSkeleton}>
      <Skeleton className={styles.skeletonShortLine} />
      <Skeleton className={styles.skeletonHeading} />
      <Skeleton className={styles.skeletonLine} />
    </div>
    <div className={styles.panel}><CardSkeletons timeline /></div>
  </div>
}

export function CollectionDetailPage({ page }: { page: Page }) {
  const { locale, criteria, path } = page
  const copy = labels[locale]
  const { contentPreference, store = 'auto' } = usePreferences()
  const router = useRouter()
  const navigate = useNavigate()
  const changing = useRouterState({ select: state => state.isLoading })
  const modeChanging = page.state === 'ready' && page.contentMode !== contentPreference
  const collection = !modeChanging && page.state === 'ready' && 'members' in page.data ? page.data : undefined
  const view = criteria.view === 'editorial' ? 'editorial' : 'timeline'
  const phase = timelinePhases.find(value => value === criteria.phase) ?? 'released'
  const asOfDate = collection?.as_of_date
  const id = collection?.public_id
  const first = useMemo(() => ({ items: collection?.members.items ?? [], next: collection?.members.after }), [collection])
  const load = useCallback(async (after: string, signal: AbortSignal) => {
    const query = criteriaQuery({ view, phase: view === 'timeline' ? phase : undefined, after })
    const result = await readGamePage({ data: { kind: 'members', locale, id, query }, signal })
    if (result.state === 'invalid') return 'stale' as const
    if (result.state !== 'ready' || result.contentMode !== contentPreference || !('members' in result.data)) throw new Error()
    if (result.data.as_of_date !== asOfDate) return 'stale' as const
    return { items: result.data.members.items, next: result.data.members.after }
  }, [asOfDate, contentPreference, id, locale, view, phase])
  const listing = useDirectoryPages({
    data: first, scope: contentPreference + ':' + store + ':' + path + page.query,
    canAppend: !!collection && !changing, detailLink: 'a[data-shape]', load,
  })
  const heading = collection && displayCopy(collection, locale)
  const count = collection && new Intl.NumberFormat(locale).format(collection.member_count)

  function changeView(next: typeof views[number]) {
    if (next === view) return
    listing.cancel()
    void navigate({ href: path + criteriaQuery(next === 'editorial' ? { view: next } : {}), resetScroll: false })
  }

  function changePhase(next: typeof phase) {
    if (next === phase) return
    listing.cancel()
    void navigate({ href: path + criteriaQuery({ phase: next === 'released' ? undefined : next }), resetScroll: false })
  }

  function refresh() {
    listing.cancel()
    if (criteria.after || page.state === 'invalid') {
      void navigate({ href: path + criteriaQuery(view === 'editorial' ? { view } : { phase: criteria.phase }), replace: true, resetScroll: false })
    } else void router.invalidate()
  }

  if (modeChanging) return <CollectionDetailPending />

  return <article className={styles.page}>
    <header className={styles.heading}>
      <div className={styles.titleRow}>
        {heading && collection && <div className={styles.identity}>
          <h1 lang={heading.locale}>{heading.name}</h1>
          <span className={styles.meta}>{locale === 'zh' ? `${count} 款游戏` : `${count} ${collection.member_count === 1 ? 'game' : 'games'}`}</span>
        </div>}
        <BackLink variant="ghost" size="compact" to={gamePath('collections', locale)}>
          <ArrowLeftIcon size={14} aria-hidden />{text[locale].collections}
        </BackLink>
      </div>
      {heading?.summary && <p className={styles.description} lang={heading.locale}>{heading.summary}</p>}
      {heading && heading.locale !== locale && <p className={styles.meta}>{text[locale].fallback}</p>}
    </header>
    {!collection ? <ErrorState heading="h1" title={page.state === 'invalid' ? copy.invalid : copy.unavailable}
      action={<Button variant="secondary" size="compact" disabled={changing} onClick={refresh}>
        {page.state === 'invalid' ? copy.refresh : text[locale].retry}
      </Button>} /> : <Tabs.Root value={view} onValueChange={changeView}>
      <div className={styles.tabBar}>
        <Tabs.List aria-label={copy.views}>
          {views.map(value => <Tabs.Tab key={value} value={value}>{copy[value]}</Tabs.Tab>)}
        </Tabs.List>
      </div>
      <Tabs.Panel value={view} className={styles.panel} aria-busy={listing.loading || changing} onClickCapture={listing.rememberPosition}>
        {view === 'timeline'
          ? <CollectionTimeline games={listing.results} phase={phase} onChange={changePhase} locale={locale} />
          : !listing.results.length ? <EmptyState title={copy.empty} heading="p" />
          : <div className={styles.editorialGrid}>
            {listing.results.map(game => <article key={game.public_id}><GameCard shape="editorial" game={game} locale={locale} /></article>)}
          </div>}
        {listing.showSkeleton && <CardSkeletons timeline={view === 'timeline'} />}
        {listing.issue && <div className={styles.pageStatus}>
          <p role="status">{listing.issue === 'stale' ? copy.stale : copy.loadFailed}</p>
          <Button variant="secondary" size="compact" disabled={changing}
            onClick={listing.issue === 'stale' ? refresh : listing.loadMore}>
            {listing.issue === 'stale' ? copy.refresh : text[locale].retry}
          </Button>
        </div>}
        {listing.next && <div ref={listing.sentinel} className={styles.sentinel} aria-hidden="true" />}
      </Tabs.Panel>
    </Tabs.Root>}
  </article>
}
