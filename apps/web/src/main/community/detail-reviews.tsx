import { lazy, Suspense, useEffect, useRef, useState } from 'react'
import { useLocation, useNavigate } from '@tanstack/react-router'
import { CaretRightIcon } from '@phosphor-icons/react/dist/ssr/CaretRight'
import { CaretDownIcon } from '@phosphor-icons/react/dist/ssr/CaretDown'
import { ChatTextIcon } from '@phosphor-icons/react/dist/ssr/ChatText'
import { SortDescendingIcon } from '@phosphor-icons/react/dist/ssr/SortDescending'
import { ThumbsUpIcon } from '@phosphor-icons/react/dist/ssr/ThumbsUp'
import { ThumbsDownIcon } from '@phosphor-icons/react/dist/ssr/ThumbsDown'
import { PencilSimpleIcon } from '@phosphor-icons/react/dist/ssr/PencilSimple'
import { PencilLineIcon } from '@phosphor-icons/react/dist/ssr/PencilLine'
import { PlusIcon } from '@phosphor-icons/react/dist/ssr/Plus'
import { LockSimpleIcon } from '@phosphor-icons/react/dist/ssr/LockSimple'
import { isPublicID } from '../../catalog/public-path'
import { signIn } from '../../account/current'
import { accountPath } from '@gofurry/account/profile'
import { Button, ButtonLink, IconLink } from '../ui/actions'
import { FilterChip } from '../ui/choices'
import { DropdownMenu, MenuRadioGroup, MenuRadioItem, Tooltip } from '../ui/overlays'
import { EmptyState, ErrorState, LoadingRegion } from '../ui/feedback'
import { LoadMore, useAppend } from '../profile/append'
import { AuthorLabel, useCommunity, useRead, type Target, type Page } from './client'
import { Attitude, DeleteReview, ReviewActions, ReviewText, type Review, type Summary } from './reviews'
import { ReviewLock } from './services'
import { reviewChanged, useReviewRefresh, usePublicRefresh, useProfileRefresh } from './visibility'
import s from './detail-reviews.module.scss'

const ReviewDialog = lazy(() => import('./quick-review').then(m => ({ default: m.ReviewDialog })))

type Row = Review & { expanded?: boolean; revealed?: boolean }
type Feed = Summary & Page<Row> & { page?: number; text_yes: number; own: Review | null }
type Filters = { attitude: string; sort: string; focus: string }

function score({ yes, no }: Summary) {
  const total = yes + no
  const percent = total >= 5 ? Math.round((100 * yes) / total) : null
  return {
    total,
    percent,
    tone: percent === null ? undefined : percent >= 80 ? 'good' : percent >= 50 ? 'mixed' : 'poor',
  }
}

function Votes({ value, compact = false }: { value: Summary; compact?: boolean }) {
  const { t } = useCommunity()
  return (
    <span className={s.votes}>
      {([true, false] as const).map(positive => {
        const Icon = positive ? ThumbsUpIcon : ThumbsDownIcon
        const label = positive ? t('推荐', 'Recommended') : t('不推荐', 'Not recommended')
        const count = positive ? value.yes : value.no
        return (
          <span key={label} data-positive={positive} aria-label={label + ' ' + count}>
            <Icon aria-hidden size={16} />
            {!compact && label} {count}
          </span>
        )
      })}
    </span>
  )
}

function SummaryButton({ value, activate }: { value: Summary; activate: () => void }) {
  const { t } = useCommunity()
  const { total, percent, tone } = score(value)
  return (
    <button type="button" className={s.summary} onClick={activate} data-tone={tone}>
      {!total ? (
        <>
          <ChatTextIcon aria-hidden size={18} />
          {t('暂无评价', 'No reviews yet')}
        </>
      ) : (
        <>
          {percent !== null ? (
            <strong>
              <ThumbsUpIcon size={18} weight="fill" aria-hidden />
              {percent}% {t('推荐', 'Recommended')}
            </strong>
          ) : (
            <Votes compact value={value} />
          )}
          <span>
            {total}
            {t(' 人评价', total === 1 ? ' review' : ' reviews')}
          </span>
        </>
      )}
      <CaretRightIcon size={14} aria-hidden />
    </button>
  )
}

// Keep controls off unrelated tab URLs. Restore only an explicit return to this entity.
export function useReviewTab(id: string | undefined) {
  const { session, mode, locale } = useCommunity()
  const scope = [id, session, mode, locale].join('/')
  const location = useLocation()
  const saved = useRef<{ scope: string; attitude?: string; sort?: string; y: number }>(undefined)
  const returning = useRef(false)
  useEffect(() => {
    if (!returning.current || saved.current?.scope !== scope) return
    returning.current = false
    const y = saved.current.y
    const frame = requestAnimationFrame(() => window.scrollTo(0, y))
    return () => cancelAnimationFrame(frame)
  }, [location.searchStr, scope])
  return (to: string) => {
    const params = new URLSearchParams(location.searchStr)
    if (params.get('tab') === 'reviews') {
      saved.current = {
        scope,
        attitude: params.get('attitude') ?? undefined,
        sort: params.get('sort') ?? undefined,
        y: window.scrollY,
      }
    }
    const previous = to === 'reviews' && saved.current?.scope === scope ? saved.current : undefined
    returning.current = !!previous
    return { attitude: previous?.attitude, sort: previous?.sort, review: undefined }
  }
}

function query(item: Target, f: Filters, page: number) {
  return {
    action: 'reviews',
    kind: item.kind,
    target: item.id,
    sort: f.sort,
    page,
    append: page > 0 || undefined,
    id: f.focus,
    positive: f.attitude ? f.attitude === 'yes' : undefined,
  }
}

// One request feeds both placements. The overview tab only needs a public aggregate.
export function useDetailReviews(item: Target | undefined, open: boolean, activate: () => void) {
  const { t, session, mode, locale, root } = useCommunity()
  const params = new URLSearchParams(useLocation().searchStr)
  const attitude = params.get('attitude')
  const sort = params.get('sort')
  const review = params.get('review') ?? ''
  const f: Filters = {
    attitude: attitude === 'yes' || attitude === 'no' ? attitude : '',
    sort: sort === 'oldest' || sort === 'popular' ? sort : '',
    focus: isPublicID(review) ? review : '',
  }
  const scope = [item?.kind, item?.id, locale, mode, session].join('/')
  // When leaving Reviews the active feed already contains the summary.
  const [last, setLast] = useState<{ scope: string; filters: Filters }>()
  const active = open ? f : last?.scope === scope ? last.filters : undefined
  const read = useRead<Feed | Summary>(
    !item ? null : active ? query(item, active, 0) : { action: 'summary', kind: item.kind, target: item.id },
    !active,
    0,
    5,
  )
  useEffect(() => {
    if (open) setLast({ scope, filters: f })
    if (open) read.revalidate()
  }, [open, scope, f.sort, f.attitude, f.focus])
  const [recent, setRecent] = useState<{ scope: string; value: Summary }>()
  useEffect(() => {
    if (read.data) {
      const { yes, no, texts } = read.data
      setRecent({ scope, value: { yes, no, texts } })
    } else if (read.error) setRecent(undefined)
  }, [scope, read.data?.yes, read.data?.no, read.data?.texts, read.error])
  usePublicRefresh(read.revalidate)
  useReviewRefresh(item?.id, read.reload)
  useProfileRefresh(read.reload)
  if (!item) return {}
  const summary = read.data ?? (recent?.scope === scope && !read.error ? recent.value : undefined)
  const correction = t('资料纠错', 'Suggest a correction')
  return {
    ready: !!read.data || !!read.error,
    correction: (
      <Tooltip
        trigger={
          <IconLink
            href={root + '/submit?kind=' + item.kind + '_fix&target=' + item.id}
            aria-label={correction}
          >
            <PencilLineIcon size={19} />
          </IconLink>
        }
      >
        {correction}
      </Tooltip>
    ),
    summary: summary ? (
      <SummaryButton value={summary} activate={activate} />
    ) : read.error && !open ? (
      <Button size="compact" variant="ghost" onClick={read.reload}>
        {t('重新加载评价', 'Retry reviews')}
      </Button>
    ) : (
      <span className={s.reserve} />
    ),
    panel: open && (
      <Panel
        key={scope}
        item={item}
        filters={f}
        remember={read.remember}
        stamp={read.expires}
        data={read.data && 'items' in read.data ? read.data : undefined}
        error={read.error}
        reload={read.reload}
      />
    ),
  }
}

function Overview({ value, edit }: { value: Feed; edit: () => void }) {
  const { session, main, locale, t } = useCommunity()
  const { total, percent, tone } = score(value)
  const own = value.own
  const locked = own?.status === 'banned' || main !== 'active' || own?.paused
  const Icon = own?.positive ? ThumbsUpIcon : ThumbsDownIcon
  return (
    <section className={s.overview} data-tone={tone} aria-label={t('推荐率', 'Recommendations')}>
      <div className={s.score}>
        {percent !== null && (
          <strong aria-label={t('推荐率', 'Recommended') + ' ' + percent + '%'}>{percent}%</strong>
        )}
        {total ? (
          <span>
            {total}
            {t(' 人评价', total === 1 ? ' review' : ' reviews')}
          </span>
        ) : (
          <b>
            <ChatTextIcon aria-hidden size={20} />
            {t('暂无评价', 'No reviews yet')}
          </b>
        )}
      </div>
      {total > 0 && (
        <div className={s.distribution}>
          <Votes value={value} />
          {percent !== null && (
            <div className={s.bar} aria-hidden>
              <div style={{ width: (100 * value.yes) / total + '%' }} />
            </div>
          )}
        </div>
      )}
      <div className={s.edit}>
        {!session ? (
          <Button onClick={() => signIn()}>{t('登录后评价', 'Sign in to review')}</Button>
        ) : locked ? (
          <ButtonLink
            variant="secondary"
            href={
              accountPath(locale, 'security') + '#service-' + (own?.status === 'banned' ? own.id : 'main')
            }
          >
            <LockSimpleIcon size={16} />
            {own?.status === 'banned'
              ? t('评价已被封禁', 'Review restricted')
              : t('评价功能受限', 'Reviews restricted')}
          </ButtonLink>
        ) : !own ? (
          <Button icon={<PlusIcon />} onClick={edit} aria-haspopup="dialog">
            {t('发表评价', 'Write a review')}
          </Button>
        ) : own.status !== 'published' ? (
          <ButtonLink variant="secondary" href={accountPath(locale, 'reviews') + '?review=' + own.id}>
            {own.status === 'pending'
              ? t('审核中', 'Pending review')
              : t('查看评价状态', 'View review status')}
          </ButtonLink>
        ) : (
          <Button
            variant="secondary"
            aria-haspopup="dialog"
            onClick={edit}
            className={s.chosen}
            data-positive={own.positive}
            icon={<Icon />}
          >
            {own.positive ? t('已推荐', 'Recommended') : t('不推荐', 'Not recommended')}
            <PencilSimpleIcon aria-hidden size={15} />
          </Button>
        )}
      </div>
    </section>
  )
}

function Toolbar({ data, filters, kind }: { data: Feed; filters: Filters; kind: Target['kind'] }) {
  const { t } = useCommunity()
  const navigate = useNavigate()
  const { attitude, sort } = filters
  const sorts = [
    ['latest', t('最新优先', 'Newest')],
    ['popular', t('获赞最多', 'Most liked')],
    ['oldest', t('最早优先', 'Oldest')],
  ] as const
  const order = sorts.find(([k]) => k === sort)?.[1] ?? sorts[0][1]
  function change(next: string, order: string) {
    void navigate({
      to: '.',
      resetScroll: false,
      hash: '',
      search: prev => ({
        ...prev,
        tab: kind === 'game' ? 'reviews' : undefined,
        review: undefined,
        attitude: next || undefined,
        sort: order && order !== 'latest' ? order : undefined,
      }),
    })
  }
  const chips = [
    ['', t('全部', 'All'), data.texts],
    ['yes', t('推荐', 'Recommended'), data.text_yes],
    ['no', t('不推荐', 'Not recommended'), data.texts - data.text_yes],
  ] as const
  return (
    <>
      {kind === 'site' && (
        <h2>
          {t('文字评价', 'Written reviews')} <span>{data.texts}</span>
        </h2>
      )}
      <div className={s.toolbar}>
        <div role="group" aria-label={t('推荐态度', 'Recommendation')}>
          {chips.map(([id, label, n]) => {
            const Icon = id === 'yes' ? ThumbsUpIcon : ThumbsDownIcon
            return (
              <FilterChip
                key={id}
                selected={attitude === id}
                onSelect={() => change(id, sort)}
                icon={id ? <Icon size={15} aria-hidden /> : false}
                label={label + ' ' + n}
              />
            )
          })}
        </div>
        <DropdownMenu
          trigger={
            <Button
              className={s.sort}
              size="compact"
              variant="ghost"
              aria-label={t('排序', 'Sort') + ' · ' + order}
              icon={<SortDescendingIcon />}
            >
              <span>{order}</span>
              <CaretDownIcon size={14} />
            </Button>
          }
        >
          <MenuRadioGroup value={sort || 'latest'} onValueChange={v => change(attitude, String(v))}>
            {sorts.map(([value, label]) => (
              <MenuRadioItem key={value} value={value}>
                {label}
              </MenuRadioItem>
            ))}
          </MenuRadioGroup>
        </DropdownMenu>
      </div>
    </>
  )
}

type Open = (action: 'edit' | 'delete') => void
function Card({
  row: r,
  item,
  open,
  own,
  remember,
  patch,
}: {
  patch: (value: Partial<Row>) => void
  row: Row
  item: Target
  open: Open
  own: Review | null
  remember: () => void
}) {
  const { locale, t, main } = useCommunity()
  const created = new Date(r.created)
  const stamp =
    created.toLocaleString(locale) +
    (r.edited ? ' · ' + t('已编辑 ', 'Edited ') + new Date(r.edited).toLocaleString(locale) : '')
  const mine = own?.id === r.id && r.mine
  return (
    <article id={'review-' + r.id} className={s.card}>
      <header>
        {r.author && <AuthorLabel user={r.author} onVisit={remember} />}
        {!r.lock && (
          <>
            {mine && <small>{t('我', 'Me')}</small>}
            <Attitude positive={r.positive} />
          </>
        )}
        <time dateTime={r.created} title={stamp}>
          {created.toLocaleDateString(locale)}
          {r.edited && t(' · 已编辑', ' · Edited')}
        </time>
      </header>
      {r.lock ? (
        <ReviewLock kind={r.lock} />
      ) : (
        <>
          <ReviewText review={r} collapsible view={r} update={patch} />
          <ReviewActions
            review={r}
            onLiked={patch}
            item={item}
            edit={mine && main === 'active' ? () => open('edit') : undefined}
            remove={mine ? () => open('delete') : undefined}
          />
        </>
      )}
    </article>
  )
}

// If the snapshot expired, restore at most three additional batches.
let position: { key: string; page: number; y: number } | undefined

function Stream({
  first,
  remember,
  filters,
  item,
  open,
  reload,
}: {
  first: Feed
  remember: (data: Feed) => void
  filters: Filters
  item: Target
  open: Open
  reload: () => void
}) {
  const { t, session, locale, mode } = useCommunity()
  const navigation = useLocation()
  const key = [
    navigation.state.__TSR_key,
    item.kind,
    item.id,
    locale,
    mode,
    session,
    filters.attitude,
    filters.sort,
    filters.focus,
  ].join('/')
  const restore = useRef(position?.key === key ? position : undefined)
  const [batch, set] = useState({ rows: first.items, more: first.more, page: first.page ?? 0 })
  const latest = useRef(batch)
  function commit(rows: Row[], more: boolean, page: number) {
    latest.current = { rows, more, page }
    set(latest.current)
    // Bound inactive snapshots, including long reviews. Active scrolling stays continuous.
    remember(
      page < 5
        ? { ...first, items: rows, more, page }
        : { ...first, items: rows.slice(0, 60), more: true, page: 4 },
    )
  }
  const { rows, more, page } = batch
  const { state, load } = useAppend<Page<Review>>(
    next => {
      const { rows, page } = latest.current
      const ids = new Set(rows.map(x => x.id))
      const fresh = next.items.filter(x => !ids.has(x.id))
      commit(rows.concat(fresh), next.more && fresh.length > 0, page + 1)
    },
    false,
    reload,
  )
  const focus = filters.focus
  const available = focus && first.items[0]?.id === focus && !first.items[0].lock
  useEffect(() => {
    if (restore.current) return
    if (available) document.getElementById('review-' + focus)?.scrollIntoView({ block: 'center' })
    else if (focus) document.getElementById('review-unavailable')?.scrollIntoView({ block: 'center' })
  }, [focus, available])
  useEffect(() => {
    const saved = restore.current
    if (!saved || state !== 'idle') return
    if (more && page < Math.min(saved.page, 3)) {
      load(query(item, filters, page + 1))
      return
    }
    const frame = requestAnimationFrame(() => {
      window.scrollTo(0, saved.y)
      restore.current = undefined
      if (position === saved) position = undefined
    })
    return () => cancelAnimationFrame(frame)
  }, [state, page, more, item, filters, load])
  return (
    <>
      {focus && !available && (
        <p role="status" id="review-unavailable">
          {t('这条评价暂不可用。', 'This review is unavailable.')}
        </p>
      )}
      {rows.length ? (
        <>
          {rows.map(row => (
            <Card
              key={row.id}
              row={row}
              patch={value => {
                const current = latest.current
                commit(
                  current.rows.map(r => (r.id === row.id ? { ...r, ...value } : r)),
                  current.more,
                  current.page,
                )
              }}
              item={item}
              open={open}
              own={first.own}
              remember={() => {
                position = { key, page, y: window.scrollY }
              }}
            />
          ))}
          <LoadMore more={more} state={state} next={() => load(query(item, filters, page + 1))} />
        </>
      ) : (
        <EmptyState
          title={
            filters.attitude
              ? t('暂无符合条件的评价', 'No matching reviews')
              : first.yes + first.no
                ? t('暂无文字评价', 'No written reviews yet')
                : t('暂时还没有人评价', 'No reviews yet')
          }
        />
      )}
    </>
  )
}

function Panel({
  data,
  remember,
  stamp,
  filters,
  item,
  error,
  reload,
}: {
  data?: Feed
  stamp?: number
  remember: (data: Feed) => void
  filters: Filters
  item: Target
  error?: string
  reload: () => void
}) {
  const { t } = useCommunity()
  const [dialog, set] = useState<{ action: 'edit' | 'delete'; own: Review | null }>()
  function close() {
    set(undefined)
  }
  const open: Open = action => {
    if (data) set({ action, own: data.own })
  }
  // BroadcastChannel notifies other channel instances in this document too.
  // The storage fallback only notifies other tabs.
  const saved = () => {
    if (typeof BroadcastChannel !== 'function') reload()
  }
  return (
    <div className={s.panel}>
      {data ? (
        <>
          <Overview value={data} edit={() => open('edit')} />
          {data.texts > 0 && <Toolbar data={data} filters={filters} kind={item.kind} />}
          <Stream
            key={JSON.stringify([filters, stamp])}
            remember={remember}
            first={data}
            item={item}
            filters={filters}
            open={open}
            reload={reload}
          />
        </>
      ) : error ? (
        <ErrorState
          title={error}
          action={
            <Button variant="secondary" onClick={reload}>
              {t('重试', 'Retry')}
            </Button>
          }
        />
      ) : (
        <LoadingRegion label={t('加载中', 'Loading')} />
      )}
      {dialog &&
        (dialog.action === 'delete' && dialog.own ? (
          <DeleteReview
            own={dialog.own}
            detail={{ kind: item.kind, target: item.id }}
            cancel={close}
            done={() => {
              close()
              saved()
              reviewChanged(item.id)
            }}
          />
        ) : (
          <Suspense fallback={<LoadingRegion label={t('加载中', 'Loading')} />}>
            <ReviewDialog
              fixed={{ item, own: dialog.own }}
              initialKind={item.kind}
              saved={saved}
              close={close}
            />
          </Suspense>
        ))}
    </div>
  )
}
