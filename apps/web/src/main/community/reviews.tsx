import { ReviewLock, ServiceLink } from './services'
import { signIn } from '../../account/current'
import { accountPath } from '@gofurry/account/profile'
import { useEffect, useState, useRef } from 'react'
import { LoadingRegion, EmptyState, Spinner } from '../ui/feedback'
import { Link, useLocation } from '@tanstack/react-router'
import { Button } from '../ui/actions'
import { useReviewRefresh, usePublicRefresh } from './visibility'
import { TargetImage } from './target'
import { ThumbsUpIcon } from '@phosphor-icons/react/dist/ssr/ThumbsUp'
import { ThumbsDownIcon } from '@phosphor-icons/react/dist/ssr/ThumbsDown'
import { Checkbox, RadioGroup, Radio } from '../ui/choices'
import { Textarea } from '../ui/fields'
import { SelectField } from '../ui/picker-fields'
import {
  AuthorLabel,
  choices,
  Login,
  More,
  s,
  targetURL,
  useCommunity,
  useRead,
  useWrite,
  type Page,
  type Target,
  type Author,
  type Detail,
} from './client'

type Summary = { yes: number; no: number; texts: number }
export const statuses = {
  banned: ['已封禁', 'Restricted'],
  pending: ['待审核', 'Pending'],
  hidden: ['已隐藏', 'Hidden'],
  rejected: ['未通过', 'Declined'],
  published: ['已发布', 'Published'],
}
export type Review = {
  lock?: 'review' | 'account'
  paused?: boolean
  id: string
  body: string
  positive: boolean
  spoiler: boolean
  created: string
  edited?: string
  author: Author
  mine: boolean
  liked: boolean
  likes: number
  revision: number
  status: keyof typeof statuses
  reason?: string
}
type List = Page<Review> & Summary & { own?: Review }
function Score({ value }: { value: Summary }) {
  const { t } = useCommunity()
  const { yes, no } = value,
    total = yes + no
  return (
    <span className={s.line}>
      <strong>GoFurry · {t('社区评价', 'Community reviews')}</strong>
      {!total ? (
        t('暂无评价', 'No ratings yet')
      ) : (
        <>
          {total >= 5 && (
            <strong>
              {Math.round((100 * yes) / total)}% {t('好评', 'positive')} · {total} {t('人评价', 'ratings')}
            </strong>
          )}
          <span>
            {t('推荐', 'Recommended')} {yes} · {t('不推荐', 'Not recommended')} {no}
          </span>
        </>
      )}
    </span>
  )
}

export function CommunityHeader({ kind, target, open }: { open: boolean } & Detail) {
  const { t, root } = useCommunity()
  const { data } = useRead<Summary>(open ? null : { action: 'summary', kind, target }, true)
  return (
    <div className={s.spread}>
      {data && data.yes + data.no > 0 && (
        <a href="?tab=reviews">
          <Score value={data} />
        </a>
      )}
      <a href={root + '/submit?kind=' + kind + '_fix&target=' + target}>
        {t('纠错', 'Suggest a correction')}
      </a>
    </div>
  )
}
export function Contributors({ kind, target }: Detail) {
  const { t } = useCommunity()
  const { data, reload } = useRead<Page<Author & { recommended: boolean; corrected: boolean }>>(
    { action: 'contributors', kind, target },
    true,
  )
  usePublicRefresh(reload)
  const [all, expand] = useState(false)
  if (!data?.items.length) return null
  return (
    <section className={s.stack}>
      <h3>{t('贡献者', 'Contributors')}</h3>
      {data.items.slice(0, all ? undefined : 5).map(a => (
        <div key={a.uid} className={s.spread}>
          <AuthorLabel user={a} />
          <small>
            {[a.recommended && t('推荐收录', 'Discovery'), a.corrected && t('资料修正', 'Correction')]
              .filter(Boolean)
              .join(' · ')}
          </small>
        </div>
      ))}
      {data.items.length > 5 && (
        <Button variant="ghost" aria-expanded={all} onClick={() => expand(!all)}>
          {all ? t('收起', 'Show less') : t('查看更多', 'Show more')}
        </Button>
      )}
    </section>
  )
}
function LongText({ body }: { body: string }) {
  const { t } = useCommunity()
  const ref = useRef<HTMLParagraphElement>(null)
  const [expanded, expand] = useState(false)
  const [long, mark] = useState(false)
  useEffect(() => {
    const el = ref.current!
    const observer = new ResizeObserver(() =>
      mark(el.scrollHeight > parseFloat(getComputedStyle(el).lineHeight) * 6 + 1),
    )
    observer.observe(el)
    return () => observer.disconnect()
  }, [body])
  return (
    <>
      <p ref={ref} className={s.body} data-clamp={!expanded || undefined}>
        {body}
      </p>
      {long && (
        <Button size="compact" variant="ghost" aria-expanded={expanded} onClick={() => expand(!expanded)}>
          {expanded ? t('收起', 'Show less') : t('展开', 'Read more')}
        </Button>
      )}
    </>
  )
}
export function ReviewText({
  review: r,
  collapsible,
}: {
  review: Pick<Review, 'body' | 'spoiler'>
  collapsible?: boolean
}) {
  const { t } = useCommunity()
  const [open, show] = useState(false)
  if (!r.body) return null
  return (
    <>
      {r.spoiler && (
        <div className={s.line}>
          <small>{t('此评测包含剧透', 'This review contains spoilers')}</small>
          <Button variant="secondary" size="compact" aria-expanded={open} onClick={() => show(!open)}>
            {open ? t('收起', 'Hide') : t('显示评测内容', 'Show review')}
          </Button>
        </div>
      )}
      {(!r.spoiler || open) &&
        (collapsible ? <LongText body={r.body} /> : <p className={s.body}>{r.body}</p>)}
    </>
  )
}
function Report({ id, cancel }: { id: string; cancel: () => void }) {
  const { t, zh } = useCommunity()
  const [category, choose] = useState('spam'),
    [body, set] = useState(''),
    [token] = useState(() => crypto.randomUUID())
  const { busy, error, run } = useWrite()
  return (
    <section className={s.stack}>
      <h3>{t('举报评测', 'Report review')}</h3>
      <SelectField
        value={category}
        label={t('举报原因', 'Reason')}
        onValueChange={v => choose(v ?? 'other')}
        options={choices(
          {
            spam: ['垃圾广告', 'Spam'],
            harassment: ['人身攻击或骚扰', 'Harassment'],
            inappropriate: ['不适当内容', 'Inappropriate content'],
            spoiler: ['未标记剧透', 'Unmarked spoiler'],
            privacy: ['泄露私人信息', 'Private information'],
            other: ['其他', 'Other'],
          },
          zh,
        )}
      />
      <Textarea
        label={t('补充说明（选填）', 'Additional details (optional)')}
        value={body}
        onChange={e => set(e.target.value)}
        rows={3}
      />
      {error}
      <div className={s.line}>
        <Button
          loading={busy}
          disabled={Array.from(body).length > 2000}
          onClick={() =>
            void run<{ id: string }>(
              {
                action: 'report',
                id,
                token,
                body: body.trim() || t('请核实这篇评测。', 'Please check this review.'),
                category,
              },
              r => location.assign(accountPath(zh ? 'zh' : 'en', 'tickets', r.id)),
            )
          }
        >
          {t('提交举报', 'Send report')}
        </Button>
        <Button variant="ghost" onClick={cancel}>
          {t('取消', 'Cancel')}
        </Button>
      </div>
    </section>
  )
}

function ReviewRow({ review: r, detail }: { review: Review; detail: Detail }) {
  const { t, locale } = useCommunity()
  if (r.lock)
    return (
      <article id={'review-' + r.id} className={s.entry}>
        <div className={s.spread}>
          {r.author && <AuthorLabel user={r.author} />}
          <time>{new Date(r.created).toLocaleString(locale)}</time>
        </div>
        <ReviewLock kind={r.lock} />
      </article>
    )
  return (
    <article id={'review-' + r.id} className={s.entry}>
      <div className={s.spread}>
        <AuthorLabel user={r.author} />
        <Attitude positive={r.positive} />
      </div>
      <time>
        {new Date(r.created).toLocaleString(locale)} {r.edited && t('· 已编辑 ', '· Edited ')}
        {r.edited && new Date(r.edited).toLocaleDateString(locale)}
      </time>
      <ReviewText review={r} />
      <ReviewActions review={r} detail={detail} link />
    </article>
  )
}

export function ReviewActions({
  review: r,
  detail,
  link = false,
  preview = false,
}: {
  review: Pick<Review, 'id' | 'liked' | 'mine' | 'likes'>
  detail: Detail
  link?: boolean
  preview?: boolean
}) {
  const { t, session } = useCommunity()
  const [report, show] = useState(false)
  const [liked, set] = useState(r.liked)
  const { busy, error, run } = useWrite()
  return (
    <>
      <div className={s.line}>
        {!session && !preview && !link ? (
          <>
            <Button size="compact" variant="secondary" onClick={() => signIn()}>
              {t('点赞', 'Like')} · {r.likes}
            </Button>
            <Button size="compact" variant="ghost" onClick={() => signIn()}>
              {t('举报', 'Report')}
            </Button>
          </>
        ) : session && !preview && !r.mine ? (
          <>
            <Button
              size="compact"
              variant="secondary"
              aria-pressed={liked}
              loading={busy}
              onClick={() =>
                void run({ action: 'like', ...detail, id: r.id, liked: !liked }, () => set(!liked))
              }
            >
              {liked ? t('取消点赞', 'Unlike') : t('点赞', 'Like')} ·{' '}
              {r.likes + Number(liked) - Number(r.liked)}
            </Button>
            <Button size="compact" variant="ghost" onClick={() => show(!report)}>
              {t('举报', 'Report')}
            </Button>
          </>
        ) : (
          <small>
            {t('点赞', 'Likes')} {r.likes}
          </small>
        )}
        {link && <a href={'?tab=reviews&review=' + r.id + '#review-' + r.id}>{t('链接', 'Link')}</a>}
      </div>
      {error}
      {report && <Report id={r.id} cancel={() => show(false)} />}
    </>
  )
}

export function Attitude({ positive }: { positive: boolean }) {
  const { t } = useCommunity()
  const Icon = positive ? ThumbsUpIcon : ThumbsDownIcon
  return (
    <span className={s.attitude} data-positive={positive}>
      <Icon aria-hidden size={16} />
      {positive ? t('推荐', 'Recommended') : t('不推荐', 'Not recommended')}
    </span>
  )
}

function Recommendation({
  value,
  change,
  disabled,
}: {
  disabled: boolean
  value?: boolean
  change: (value: boolean) => void
}) {
  const { t } = useCommunity()
  return (
    <RadioGroup
      className={s.votes}
      disabled={disabled}
      aria-label={t('推荐态度', 'Recommendation')}
      value={value === undefined ? '' : String(value)}
      onValueChange={choice => change(choice === 'true')}
    >
      <Radio value="true" label={<Attitude positive />} />
      <Radio value="false" label={<Attitude positive={false} />} />
    </RadioGroup>
  )
}

type Draft = Pick<Review, 'body' | 'spoiler'> & { positive?: boolean }

export function useReviewForm(own?: Review) {
  const write = useWrite()
  const [changes, set] = useState<Draft>()
  const initial = { positive: own?.positive, body: own?.body ?? '', spoiler: own?.spoiler ?? false }
  const draft = changes ?? initial
  const dirty =
    draft.positive !== initial.positive || draft.body !== initial.body || draft.spoiler !== initial.spoiler
  function reset() {
    set(undefined)
    write.clearError()
  }
  return { ...write, draft, dirty, set, reset, own }
}

export function ReviewForm({
  form,
  detail,
  cancel,
  done,
  quick = false,
}: {
  form: ReturnType<typeof useReviewForm>
  detail: Detail
  cancel?: () => void
  done: (status: Review['status']) => void
  quick?: boolean
}) {
  const { t } = useCommunity()
  const { draft, own, set, busy, run } = form
  const size = Array.from(draft.body).length
  const submit = () =>
    void run<Pick<Review, 'status'>>(
      { action: 'save', ...detail, id: own?.id ?? '', revision: own?.revision ?? 0, ...draft },
      result => done(result.status),
    )
  return (
    <>
      <Recommendation
        disabled={busy}
        value={draft.positive}
        change={positive => set({ ...draft, positive })}
      />
      <Textarea
        label={t('文字评测（选填）', 'Written review (optional)')}
        rows={5}
        disabled={busy}
        value={draft.body}
        description={size + ' / 2000'}
        onChange={e => {
          const body = e.target.value
          set({ ...draft, body, spoiler: !!body.trim() && draft.spoiler })
        }}
      />
      {detail.kind === 'game' && draft.body.trim() && (
        <Checkbox
          label={t('包含剧透', 'Contains spoilers')}
          checked={draft.spoiler}
          disabled={busy}
          onCheckedChange={spoiler => set({ ...draft, spoiler })}
        />
      )}
      <div className={quick ? s.reviewActions : s.line}>
        {cancel && (
          <Button variant="ghost" disabled={busy} onClick={cancel}>
            {t('取消', 'Cancel')}
          </Button>
        )}
        <Button
          loading={busy}
          disabled={draft.positive === undefined || size > 2000 || (quick && form.conflict)}
          onClick={submit}
        >
          {quick
            ? own
              ? t('保存修改', 'Save changes')
              : t('发布评价', 'Publish review')
            : own
              ? t('保存', 'Save')
              : t('提交评价', 'Submit review')}
        </Button>
      </div>
    </>
  )
}

export function Editor({
  detail,
  own,
  done,
  personal,
}: {
  personal?: boolean
  detail: Detail
  own?: Review
  done: () => void
}) {
  const { t, session, zh } = useCommunity()
  const restricted = useCommunity().main !== 'active' || own?.status === 'banned' || !!own?.paused
  const [editing, edit] = useState(!own)
  const [confirm, ask] = useState(false)
  const form = useReviewForm(own)
  const { run, error, busy } = form
  // Refresh open detail pages without replacing work in progress.
  function refresh() {
    if (!busy && !form.dirty && !confirm) done()
  }
  useReviewRefresh(!personal && session ? detail.target : undefined, refresh)
  if (!session)
    return (
      <>
        <p>
          {t(
            '登录后参与评价，分享你的体验，帮助其他用户做出选择。',
            'Sign in to share your experience and help others choose.',
          )}
        </p>
        <Login>{t('登录评价', 'Sign in to review')}</Login>
      </>
    )
  const intent = { ...detail, id: own?.id ?? '', revision: own?.revision ?? 0 }
  return (
    <section className={personal ? s.personal : s.entry}>
      {!personal && (
        <div className={s.spread}>
          <h3>{t('我的评价', 'My rating')}</h3>
          {own && (
            <small>
              {statuses[own.status][zh ? 0 : 1]} {own.status !== 'published' && own.reason}
            </small>
          )}
        </div>
      )}
      {restricted && !own ? (
        <ServiceLink />
      ) : editing && !restricted ? (
        <ReviewForm
          form={form}
          detail={detail}
          cancel={
            own
              ? () => {
                  edit(false)
                  form.reset()
                }
              : undefined
          }
          done={() => {
            edit(false)
            done()
          }}
        />
      ) : (
        own && (
          <>
            <div className={s.line}>
              <Attitude positive={own.positive} />
              {personal && own.status !== 'published' && (
                <small>
                  {statuses[own.status][zh ? 0 : 1]} {own.reason}
                </small>
              )}
            </div>
            <ReviewText key={own.revision} review={own} />
            <div className={personal ? s.actions : s.line}>
              {personal && (
                <time dateTime={own.created}>
                  {new Date(own.created).toLocaleDateString(zh ? 'zh' : 'en')}
                </time>
              )}
              {!confirm ? (
                <>
                  {restricted ? (
                    <>
                      {own.paused && <small>{t('账号已封禁，暂停展示', 'Hidden during account ban')}</small>}
                      <ServiceLink review={own.status === 'banned' ? own.id : 'main'} />
                    </>
                  ) : (
                    <Button variant="secondary" size="compact" onClick={() => edit(true)}>
                      {t('编辑', 'Edit')}
                    </Button>
                  )}
                  <Button size="compact" className={s.remove} variant="ghost" onClick={() => ask(true)}>
                    {t('删除', 'Delete')}
                  </Button>
                </>
              ) : (
                <>
                  {t('删除整条评价及其点赞？', 'Delete the rating, text and likes?')}
                  <Button
                    variant="danger"
                    loading={busy}
                    onClick={() => void run({ action: 'delete', ...intent }, done)}
                  >
                    {t('确认删除', 'Confirm deletion')}
                  </Button>
                  <Button variant="ghost" onClick={() => ask(false)}>
                    {t('取消', 'Cancel')}
                  </Button>
                </>
              )}
            </div>
          </>
        )
      )}
      {error}
    </section>
  )
}

export function Filters({ filter, set }: { filter: string; set: (v: string) => void }) {
  const { zh, t } = useCommunity()
  return (
    <SelectField
      label={t('态度', 'Recommendation')}
      value={filter}
      options={choices(
        { all: ['全部', 'All'], yes: ['推荐', 'Recommended'], no: ['不推荐', 'Not recommended'] },
        zh,
      )}
      onValueChange={v => set(v ?? 'all')}
    />
  )
}
export function Reviews(detail: Detail) {
  const { mode, session } = useCommunity()
  const id = new URLSearchParams(useLocation().searchStr).get('review') ?? ''
  return (
    <Feed
      key={[mode, session, detail.target, id].join('/')}
      detail={detail}
      focus={/^[a-z0-9]{16}$/.test(id) ? id : ''}
    />
  )
}
function Feed({ detail, focus }: { detail: Detail; focus: string }) {
  const { zh, t } = useCommunity()
  const [filter, set] = useState('all'),
    [sort, order] = useState('latest')
  const [page, next] = useState(0),
    [previous, keep] = useState<Review[]>([])
  const { data, error, reload } = useRead<List>({
    action: 'reviews',
    ...detail,
    positive: filter === 'all' ? undefined : filter === 'yes',
    sort,
    page,
    id: focus,
  })
  const firstLoaded = page === 0 && data?.items[0]?.id === focus
  useEffect(() => {
    if (focus && firstLoaded) document.getElementById('review-' + focus)?.scrollIntoView({ block: 'center' })
  }, [focus, firstLoaded])
  const [initial, retain] = useState<List>()
  usePublicRefresh(() => {
    // Keep the owner editor mounted while replacing the public projection.
    next(0)
    keep([])
    retain(value)
    reload()
  })
  const value = data ?? initial
  const rows = [...new Map([...previous, ...(data?.items ?? [])].map(r => [r.id, r])).values()]
  function reset() {
    next(0)
    keep([])
    retain(value)
  }
  return (
    <section className={s.stack}>
      {!value && !error && <LoadingRegion label={t('加载中', 'Loading')} />}
      {value && (
        <>
          <Score value={value} />
          <Editor
            key={value.own?.revision ?? 0}
            own={value.own}
            detail={detail}
            done={() => {
              reset()
              retain(undefined)
              reload()
            }}
          />
          <h2>
            {t('文字评测', 'Written reviews')} · {value.texts}
          </h2>
          <div className={s.tools}>
            <Filters
              filter={filter}
              set={v => {
                reset()
                set(v)
              }}
            />
            <SelectField
              label={t('排序', 'Sort by')}
              value={sort}
              options={choices(
                {
                  latest: ['最新发布', 'Newest'],
                  popular: ['最受欢迎', 'Most popular'],
                  oldest: ['最早发布', 'Oldest'],
                },
                zh,
              )}
              onValueChange={v => {
                reset()
                order(v ?? 'latest')
              }}
            />
          </div>
          {data && page === 0 && focus && filter === 'all' && !firstLoaded && (
            <p>{t('这篇评测已不可用。', 'This review is no longer available.')}</p>
          )}
          {!data && !error && <Spinner label={t('加载中', 'Loading')} />}
          {data && !rows.length && <EmptyState title={t('暂无文字评测', 'No written reviews yet')} />}
          {rows.map(r => (
            <ReviewRow key={r.id} review={r} detail={detail} />
          ))}
          {data?.more && (
            <More
              next={() => {
                retain(data)
                keep(rows)
                next(page + 1)
              }}
            />
          )}
        </>
      )}
      {error && <p role="alert">{error}</p>}
    </section>
  )
}

export function PersonalReview({
  item,
  done,
  base,
}: {
  item: Review & { target: Target }
  done: () => void
  base: string
}) {
  const { locale } = useCommunity()
  return (
    <article className={s.record} id={'review-' + item.id}>
      <Link
        className={s.entity}
        to={targetURL(item.target, locale)}
        search={{ tab: 'reviews', review: item.id }}
      >
        <TargetImage item={item.target} base={base} />
        {item.target.name}
      </Link>
      <Editor
        personal
        own={item}
        detail={{ kind: item.target.kind, target: item.target.id }}
        done={done}
      />
    </article>
  )
}
