import { ReviewLock } from '../community/services'
import { LockSimpleIcon } from '@phosphor-icons/react/dist/ssr/LockSimple'
import { useEffect, useLayoutEffect, useRef, useState, type RefObject } from 'react'
import { Link, useRouterState, useNavigate } from '@tanstack/react-router'
import { ScrollArea } from '../../../../workspace/src/ui/components/ScrollArea'
import { s as community, kinds, targetURL, useCommunity, useRead, type Target } from '../community/client'
import { Attitude, ReviewActions, ReviewText, type Review } from '../community/reviews'
import { TargetImage } from '../community/target'
import { useProfileRefresh, usePublicRefresh, useReviewStatsRefresh } from '../community/visibility'
import { SortDescendingIcon } from '@phosphor-icons/react/dist/ssr/SortDescending'
import { CaretDownIcon } from '@phosphor-icons/react/dist/ssr/CaretDown'
import { DropdownMenu, MenuRadioGroup, MenuRadioItem } from '../ui/overlays'
import { useAppend, LoadMore } from './append'
import { FilterChip } from '../ui/choices'
import { DocumentScrollGauge } from '../ui/document-scroll-gauge'
import { Button, ButtonLink } from '../ui/actions'
import { Tag } from '../ui/data-display'
import { EmptyState, ErrorState, LoadingRegion } from '../ui/feedback'
import { Tabs } from '../ui/navigation'
import { ProfileHeader, type Identity, type Tab } from './identity'
import s from './public.module.scss'

type Written = Pick<
  Review,
  'lock' | 'id' | 'created' | 'spoiler' | 'body' | 'positive' | 'liked' | 'mine' | 'likes'
> & { target: Target }
type Credit = { id: string; kind: keyof typeof kinds; accepted_at: string; targets: Target[] }
export type Feed = Identity & { banned?: boolean; base: string } & (
    | { tab: 'reviews'; total: number; items: Written[] }
    | { tab: 'contributions'; total: number; items: Credit[] }
    | { tab: null }
  )
const palette = { site: 'blue', game: 'violet', site_fix: 'teal', game_fix: 'amber' } as const

function Entity({ target, base }: { target: Target; base: string }) {
  const { locale } = useCommunity()
  return (
    <Link className={s.entity + ' ' + community.publicEntity} to={targetURL(target, locale)}>
      <TargetImage item={target} base={base} />
      <bdi>{target.name}</bdi>
    </Link>
  )
}

function Records({ data, preview }: { data: Feed; preview: boolean }) {
  const { zh, t, locale } = useCommunity()
  const date = (stamp: string) => (
    <time dateTime={stamp}>{new Date(stamp).toLocaleDateString(locale)}</time>
  )
  if (!data.tab)
    return <EmptyState className={s.empty} title={t('暂无公开内容', 'No public activity yet')} />
  if (!data.total)
    return (
      <EmptyState
        className={s.empty}
        title={
          data.tab === 'reviews'
            ? t('暂无公开评价', 'No public reviews yet')
            : t('暂无公开贡献', 'No public contributions yet')
        }
      />
    )
  if (data.tab === 'reviews')
    return (
      <div className={s.reviews}>
        {data.items.map((item) => (
          <article key={item.id} className={s.card}>
            <div className={s.row}>
              <Entity target={item.target} base={data.base} />
              {date(item.created)}
            </div>
            {item.lock ? (
              <ReviewLock kind={item.lock} />
            ) : (
              <>
                <Attitude positive={item.positive} />
                <ReviewText review={item} collapsible />
                <ReviewActions
                  preview={preview}
                  item={item.target}
                  review={item}
                />
              </>
            )}
          </article>
        ))}
      </div>
    )
  return (
    <div className={s.credits}>
      {data.items.map((item) => (
        <article key={item.id} className={s.card}>
          <div className={s.row}>
            <Tag palette={palette[item.kind]}>{kinds[item.kind][zh ? 0 : 1]}</Tag>
            {date(item.accepted_at)}
          </div>
          {item.targets.map((target) => (
            <Entity key={target.kind + target.id} target={target} base={data.base} />
          ))}
        </article>
      ))}
    </div>
  )
}

// Retain only scroll coordinates across route unmounts. Rows live inside the
// current viewer/mode/profile and are invalidated on visibility changes.
const offsets = new Map<string, number>()
type Batch = { page: number; feed: Feed; more: boolean; expires: number }
type Memory = { sort: string; filter: string; y: number; batch: Batch }
type StreamProps = {
  sort: string
  first: Feed
  expires: number
  kind: string
  preview: boolean
  viewport: RefObject<HTMLDivElement | null>
  memory: Map<Tab, Memory>
  restore: number
  reload: () => void
}
function combine<T extends { id: unknown }>(before: T[], after: T[]) {
  return [...new Map([...before, ...after].map((item) => [item.id, item])).values()]
}
function Stream({ first, expires, kind, sort, preview, viewport, memory, restore, reload }: StreamProps) {
  const [batch, set] = useState<Batch>(() => {
    const saved = first.tab && memory.get(first.tab)
    const old = saved && saved.batch.feed
    if (
      saved &&
      saved.batch.expires > Date.now() &&
      saved.filter === kind &&
      saved.sort === sort &&
      first.tab &&
      old?.tab &&
      old.total === first.total &&
      first.items.every((item, i) => item.id === old.items[i]?.id)
    ) {
      // Refresh the first batch including current review interactions.
      if (first.tab === 'reviews' && old.tab === 'reviews')
        return {
          ...saved.batch,
          feed: { ...first, items: combine(first.items, old.items.slice(first.items.length)) },
        }
      if (first.tab === 'contributions' && old.tab === 'contributions')
        return {
          ...saved.batch,
          feed: { ...first, items: combine(first.items, old.items.slice(first.items.length)) },
        }
    }
    return { feed: first, expires, page: 0, more: !!first.tab && first.total > first.items.length }
  })
  const firstSize = first.tab ? first.items.length : 0
  const { feed, page, more } = batch
  const { state, load } = useAppend<Feed>(
    (next) => {
      if (!next.tab || !feed.tab || next.total !== feed.total) return reload()
      const meta = { expires: batch.expires, page: page + 1, more: next.items.length > 0 && (page + 2) * firstSize < next.total }
      if (next.tab === 'reviews' && feed.tab === 'reviews') {
        set({ ...meta, feed: { ...next, items: combine(feed.items, next.items) } })
      } else if (next.tab === 'contributions' && feed.tab === 'contributions') {
        set({ ...meta, feed: { ...next, items: combine(feed.items, next.items) } })
      } else reload()
    },
    preview,
    reload,
  )
  const target = useRef(restore)
  useLayoutEffect(() => {
    if (!feed.tab || !viewport.current) return
    const node = viewport.current
    const snapshot = { sort, filter: kind, y: node.scrollTop, batch }
    if (page < 5) memory.set(feed.tab, snapshot)
    else memory.delete(feed.tab)
    if (target.current > 0) {
      node.scrollTop = target.current
      if (node.scrollTop >= target.current - 1 || !more) target.current = 0
    }
    const save = () => {
      snapshot.y = node.scrollTop
      if (node.scrollTop + node.clientHeight < node.scrollHeight - 2) target.current = 0
    }
    save()
    node.addEventListener('scroll', save)
    return () => node.removeEventListener('scroll', save)
  }, [batch, kind, sort, viewport, memory])
  return (
    <>
      <Records data={feed} preview={preview} />
      {feed.tab && feed.total > 0 && (
        <LoadMore
          root={viewport}
          more={more}
          state={state}
          next={() =>
            load({ action: 'profile', uid: first.author.uid, tab: feed.tab, kind, sort, page: page + 1 })
          }
        />
      )}
    </>
  )
}

function query(raw: string) {
  const params = new URLSearchParams(raw)
  const tab = params.get('tab')
  const kind = params.get('kind')
  const sort = params.get('sort')
  return {
    sort: sort === 'oldest' || (sort === 'popular' && tab !== 'contributions') ? sort : '',
    preview: params.get('preview') === 'visitor',
    tab: tab === 'reviews' || tab === 'contributions' ? tab : '',
    kind: kind === 'game' || kind === 'site' ? kind : '',
  }
}

// While a detail route is loading, keep the outgoing profile on its own
// search and history entry. Reading the destination search would collapse the
// current list and overwrite its scroll position on a quick Back.
function useProfileLocation() {
  return useRouterState({
    select: ({ location, resolvedLocation }) =>
      resolvedLocation &&
      location.pathname !== resolvedLocation.pathname &&
      resolvedLocation.pathname.includes('/users/')
        ? resolvedLocation
        : location,
  })
}

export function PersonalPage({ uid, initial }: { uid: number; initial?: Feed }) {
  const { mode, session, locale, checking } = useCommunity()
  const location = useProfileLocation()
  const { preview } = query(location.searchStr)
  return (
    <Profile
      key={[uid, preview ? '' : session, mode, locale, preview].join('/')}
      uid={uid}
      initial={checking ? initial : undefined}
      location={location}
    />
  )
}

function Profile({ uid, location, initial }: { initial?: Feed; uid: number; location: ReturnType<typeof useProfileLocation> }) {
  const { t, session, mode, locale, root } = useCommunity()
  const navigate = useNavigate()
  const { preview, tab, kind, sort } = query(location.searchStr)
  const read = useRead<Feed>({ action: 'profile', uid, tab, kind, sort, page: 0 }, preview, 0, 2, !location.searchStr ? initial : undefined)
  const [memory] = useState(() => new Map<Tab, Memory>())
  function invalidate() {
    memory.clear()
    read.reload()
  }
  usePublicRefresh(() => {
    if (read.expires && Date.now() >= read.expires) {
      memory.clear()
      read.revalidate()
    }
  })
  useProfileRefresh(invalidate)
  useReviewStatsRefresh(invalidate)
  const data = read.data ?? read.previous
  const active = data?.tab
  const viewport = useRef<HTMLDivElement>(null)
  const surface = useRef<HTMLDivElement>(null)
  const entry = [
    uid,
    preview ? '' : session,
    mode,
    locale,
    location.state.__TSR_key,
    preview,
    tab,
    kind,
    sort,
  ].join('|')
  const scrollToContent = useRef<number | undefined>(undefined)
  function top() {
    const node = viewport.current
    if (node && surface.current)
      node.scrollTop += surface.current.getBoundingClientRect().top - node.getBoundingClientRect().top
  }
  function select(next: Tab, filter?: string, order?: string) {
    const saved = memory.get(next)
    const nextKind = filter ?? saved?.filter ?? ''
    const nextSort = order ?? (next === active ? sort : saved?.sort) ?? ''
    if (next === active && nextKind === kind && nextSort === sort) {
      top()
      return
    }
    scrollToContent.current = order !== undefined || filter !== undefined ? 0 : (saved?.y ?? 0)
    void navigate({
      to: '.',
      search: {
        preview: preview ? 'visitor' : undefined,
        tab: next,
        kind: nextKind || undefined,
        sort: nextSort || undefined,
      },
      resetScroll: false,
    })
  }
  useEffect(() => {
    const result = read.data
    if (!result || result.banned) return
    const params = new URLSearchParams(location.searchStr)
    const valid = result.tab !== 'reviews' && sort === 'popular' ? '' : sort
    if (
      (tab && result.tab !== tab) ||
      params.has('page') ||
      (params.has('sort') && params.get('sort') !== (valid || null))
    ) {
      void navigate({
        to: '.',
        search: {
          preview: preview ? 'visitor' : undefined,
          tab: result.tab || undefined,
          kind: kind || undefined,
          sort: valid || undefined,
        },
        replace: true,
        resetScroll: false,
      })
    }
  }, [read.data, tab, kind, sort, preview, location.searchStr, navigate])
  useLayoutEffect(() => {
    const node = viewport.current
    if (!node || !read.data || !location.pathname.includes('/users/')) return
    const y = scrollToContent.current ?? offsets.get(entry)
    if (scrollToContent.current !== undefined) top()
    if (y) node.scrollTop = Math.max(node.scrollTop, y)
    else if (y === undefined) node.scrollTop = 0
    scrollToContent.current = undefined
    const save = () => {
      if (window.location.pathname !== location.pathname) return
      offsets.set(entry, node.scrollTop)
      const panel = surface.current
      if (panel)
        panel.toggleAttribute(
          'data-stuck',
          panel.getBoundingClientRect().top <= node.getBoundingClientRect().top + 0.5,
        )
    }
    save()
    if (offsets.size > 64) offsets.delete(offsets.keys().next().value!)
    node.addEventListener('scroll', save)
    return () => node.removeEventListener('scroll', save)
  }, [entry, read.data, location.pathname])
  const total = active ? (data?.[active] ?? 0) : 0
  const sites = (active === 'reviews' ? data?.site_reviews : data?.site_contributions) ?? 0
  const counts = [total, sites, total - sites]
  const sorts = [
    ['', t('最新优先', 'Newest')],
    ['oldest', t('最早优先', 'Oldest')],
  ]
  if (active === 'reviews') sorts.push(['popular', t('获赞最多', 'Most liked')])
  const order = sorts.find(([value]) => sort === value)?.[1] ?? sorts[0][1]
  const loading = <LoadingRegion label={t('加载中', 'Loading')} />
  return <>
    <ScrollArea className={s.scroll} ref={viewport} label={t('个人主页', 'Profile')}>
      <div className={s.page}>
        {read.error ? (
          <div className={s.unavailable}>
            {read.status === 404 ? (
              <EmptyState
                heading="h1"
                title={t('无法查看此主页', 'Profile unavailable')}
                description={t('该主页暂不可用。', 'This profile is currently unavailable.')}
                action={<ButtonLink href={root + '/'}>{t('返回首页', 'Back home')}</ButtonLink>}
              />
            ) : (
              <ErrorState
                heading="h1"
                title={read.error}
                action={<Button onClick={read.reload}>{t('重试', 'Retry')}</Button>}
              />
            )}
          </div>
        ) : data?.banned ? (
          <div className={s.unavailable}>
            <LockSimpleIcon size={32} aria-hidden />
            <EmptyState
              heading="h1"
              title={t('该账号已被封禁', 'This account has been banned.')}
              description={t('暂时无法查看该用户的主页。', 'This profile is currently unavailable.')}
            />
          </div>
        ) : !data ? (
          loading
        ) : (
          <>
            <ProfileHeader data={data} preview={preview} refresh={invalidate} />
            <div className={s.surface} ref={surface}>
              {!data.tab ? (
                <Records data={data} preview={preview} />
              ) : (
                <Tabs.Root value={data.tab} className={s.tabs} onValueChange={(v) => select(v as Tab)}>
                  <div className={s.sticky}>
                    <Tabs.List aria-label={t('公开内容', 'Public activity')}>
                      {data.reviews !== undefined && (
                        <Tabs.Tab value="reviews">{t('评价', 'Reviews')}</Tabs.Tab>
                      )}
                      {data.contributions !== undefined && (
                        <Tabs.Tab value="contributions">{t('贡献', 'Contributions')}</Tabs.Tab>
                      )}
                    </Tabs.List>
                  </div>
                  <Tabs.Panel value={data.tab} aria-busy={!read.data} className={s.panel}>
                    <div className={s.chips} role="group" aria-label={t('内容类型', 'Content type')}>
                      {(['', 'site', 'game'] as const).map((value, i) => (
                        <FilterChip
                          key={value}
                          palette="blue"
                          selected={value === kind}
                          onSelect={() => select(data.tab, value)}
                          label={
                            [t('全部', 'All'), t('网站', 'Sites'), t('游戏', 'Games')][i] +
                            ' ' +
                            counts[i].toLocaleString(locale)
                          }
                        />
                      ))}
                      <DropdownMenu
                        trigger={
                          <Button
                            variant="ghost"
                            size="compact"
                            className={s.sort}
                            aria-label={t('排序', 'Sort') + ' · ' + order}
                            icon={<SortDescendingIcon />}
                          >
                            <span>{order}</span>
                            <CaretDownIcon />
                          </Button>
                        }
                      >
                        <MenuRadioGroup
                          value={sort || 'latest'}
                          onValueChange={(value) =>
                            select(data.tab, kind, value === 'latest' ? '' : String(value))
                          }
                        >
                          {sorts.map(([value, label]) => (
                            <MenuRadioItem value={value || 'latest'} key={value}>
                              {label}
                            </MenuRadioItem>
                          ))}
                        </MenuRadioGroup>
                      </DropdownMenu>
                    </div>
                    {read.data ? (
                      <Stream
                        key={entry + read.expires}
                        first={read.data}
                        expires={read.expires ?? 0}
                        {...{ kind, sort, preview, viewport, memory }}
                        reload={invalidate}
                        restore={scrollToContent.current ?? offsets.get(entry) ?? 0}
                      />
                    ) : (
                      loading
                    )}
                  </Tabs.Panel>
                </Tabs.Root>
              )}
            </div>
          </>
        )}
      </div>
    </ScrollArea>
    <DocumentScrollGauge target={viewport} centered label={t('页面滚动进度', 'Page scroll progress')} />
  </>
}
