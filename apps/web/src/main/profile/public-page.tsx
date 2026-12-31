import { useEffect, useLayoutEffect, useRef } from 'react'
import { Link, useLocation, useNavigate } from '@tanstack/react-router'
import { ScrollArea } from '../../../../workspace/src/ui/components/ScrollArea'
import { s as community, kinds, targetURL, useCommunity, useRead, type Target } from '../community/client'
import { Attitude, ReviewActions, ReviewText, type Review } from '../community/reviews'
import { TargetImage } from '../community/target'
import { useProfileRefresh, useReviewStatsRefresh } from '../community/visibility'
import { AccountPages } from '../support-navigation'
import { FilterChip } from '../ui/choices'
import { Button, ButtonLink } from '../ui/actions'
import { Tag } from '../ui/data-display'
import { EmptyState, ErrorState, LoadingRegion } from '../ui/feedback'
import { Tabs } from '../ui/navigation'
import { ProfileHeader, type Identity, type Tab } from './identity'
import s from './public.module.scss'

type Written = Pick<
  Review,
  'id' | 'created' | 'spoiler' | 'body' | 'positive' | 'liked' | 'mine' | 'likes'
> & { target: Target }
type Credit = { kind: keyof typeof kinds; accepted_at: string; targets: Target[] }
type Feed = Identity & { base: string } & (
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
            <Attitude positive={item.positive} />
            <ReviewText review={item} collapsible />
            <ReviewActions
              preview={preview}
              detail={{ kind: item.target.kind, target: item.target.id }}
              review={item}
            />
          </article>
        ))}
      </div>
    )
  return (
    <div className={s.credits}>
      {data.items.map((item, i) => (
        <article key={i} className={s.card}>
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

const offsets = new Map<string, number>()
function query(raw: string) {
  const params = new URLSearchParams(raw)
  const tab = params.get('tab')
  const kind = params.get('kind')
  const n = Number(params.get('page'))
  return {
    preview: params.get('preview') === 'visitor',
    tab: tab === 'reviews' || tab === 'contributions' ? tab : '',
    kind: kind === 'game' || kind === 'site' ? kind : '',
    page: Number.isInteger(n) && n > 0 && n <= 100000 ? n : 1,
  }
}

export function PersonalPage({ uid }: { uid: number }) {
  const { mode, session, locale } = useCommunity()
  const { preview } = query(useLocation().searchStr)
  return <Profile key={[uid, preview ? '' : session, mode, locale, preview].join('/')} uid={uid} />
}

function Profile({ uid }: { uid: number }) {
  const { t, session, mode, locale, root } = useCommunity()
  const location = useLocation()
  const navigate = useNavigate()
  const { preview, tab, kind, page } = query(location.searchStr)
  const read = useRead<Feed>({ action: 'profile', uid, tab, kind, page: page - 1 }, preview)
  useProfileRefresh(read.reload)
  useReviewStatsRefresh(read.reload)
  const data = read.data ?? read.previous
  const active = data?.tab
  const viewport = useRef<HTMLDivElement>(null)
  const surface = useRef<HTMLDivElement>(null)
  const entry = [uid, session, mode, locale, location.state.__TSR_key, preview, tab, kind, page].join('|')
  const scrollToContent = useRef(false)
  function top() {
    const node = viewport.current
    if (node && surface.current)
      node.scrollTop += surface.current.getBoundingClientRect().top - node.getBoundingClientRect().top
  }
  function select(next: Tab, filter = '', n = 1, replace = false) {
    if (next === tab && filter === kind && page === n) {
      top()
      return
    }
    scrollToContent.current = !replace
    void navigate({
      to: '.',
      search: {
        preview: preview ? 'visitor' : undefined,
        tab: next,
        kind: filter || undefined,
        page: n > 1 ? n : undefined,
      },
      replace,
      resetScroll: false,
    })
  }
  useEffect(() => {
    const result = read.data
    if (!result?.tab) return
    const last = Math.max(1, Math.ceil(result.total / 20))
    if ((tab && result.tab !== tab) || page > last) select(result.tab, kind, Math.min(last, page), true)
  }, [read.data, tab, page])
  useLayoutEffect(() => {
    const node = viewport.current
    if (!node || !read.data || !location.pathname.includes('/users/')) return
    if (scrollToContent.current) top()
    else node.scrollTop = offsets.get(entry) ?? 0
    scrollToContent.current = false
    const save = () => {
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
  const loading = <LoadingRegion label={t('加载中', 'Loading')} />
  return (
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
        ) : !data ? (
          loading
        ) : (
          <>
            <ProfileHeader
              data={data}
              preview={preview}
              choose={(next) => select(next, next === active ? kind : '', next === active ? page : 1)}
              refresh={read.reload}
            />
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
                          label={[t('全部', 'All'), t('网站', 'Sites'), t('游戏', 'Games')][i]}
                        />
                      ))}
                    </div>
                    {read.data ? <Records key={entry} data={data} preview={preview} /> : loading}
                    <AccountPages
                      page={page}
                      total={data.total}
                      busy={!read.data}
                      go={(n) => select(data.tab, kind, n)}
                    />
                  </Tabs.Panel>
                </Tabs.Root>
              )}
            </div>
          </>
        )}
      </div>
    </ScrollArea>
  )
}
