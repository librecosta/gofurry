import { ServiceLink } from './services'
import { signIn } from '../../account/current'
import { accountPath } from '@gofurry/account/profile'
import { useEffect, useState, useRef } from 'react'
import { Dialog } from '../ui/dialogs'
import { DropdownMenu, MenuItem } from '../ui/overlays'
import { SharePopover } from '../ui/share-popover'
import { Radio as Choice } from '@base-ui/react/radio'
import { choiceInput } from '../../choice-input'
import { HeartIcon } from '@phosphor-icons/react/dist/ssr/Heart'
import { DotsThreeIcon } from '@phosphor-icons/react/dist/ssr/DotsThree'
import { EyeSlashIcon } from '@phosphor-icons/react/dist/ssr/EyeSlash'
import { TrashIcon } from '@phosphor-icons/react/dist/ssr/Trash'
import { PencilSimpleIcon } from '@phosphor-icons/react/dist/ssr/PencilSimple'
import { FlagIcon } from '@phosphor-icons/react/dist/ssr/Flag'
import { ShareNetworkIcon } from '@phosphor-icons/react/dist/ssr/ShareNetwork'
import { Link } from '@tanstack/react-router'
import { Button, IconButton } from '../ui/actions'
import { reviewChanged, usePublicRefresh } from './visibility'
import { TargetImage } from './target'
import { ThumbsUpIcon } from '@phosphor-icons/react/dist/ssr/ThumbsUp'
import { ThumbsDownIcon } from '@phosphor-icons/react/dist/ssr/ThumbsDown'
import { Checkbox, RadioGroup } from '../ui/choices'
import { Textarea } from '../ui/fields'
import { SelectField } from '../ui/picker-fields'
import {
  AuthorLabel,
  choices,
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

export type Summary = { yes: number; no: number; texts: number }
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
          {expanded ? t('收起', 'Show less') : t('展开全文', 'Read more')}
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
        <div className={s.spoiler} data-open={open}>
          <EyeSlashIcon size={20} aria-hidden />
          <small>{t('此评价包含剧透', 'This review contains spoilers')}</small>
          <Button variant="secondary" size="compact" aria-expanded={open} onClick={() => show(!open)}>
            {open ? t('收起内容', 'Hide content') : t('显示内容', 'Show content')}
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
    <Dialog
      title={t('举报评价', 'Report review')}
      closeLabel={t('关闭', 'Close')}
      control={{
        open: true,
        onOpenChange: v => {
          if (!v && !busy) cancel()
        },
      }}
    >
      <div className={s.stack}>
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
                  body: body.trim() || t('请核实这篇评价。', 'Please check this review.'),
                  category,
                },
                r => location.assign(accountPath(zh ? 'zh' : 'en', 'tickets', r.id)),
              )
            }
          >
            {t('提交举报', 'Send report')}
          </Button>
          <Button variant="ghost" disabled={busy} onClick={cancel}>
            {t('取消', 'Cancel')}
          </Button>
        </div>
      </div>
    </Dialog>
  )
}

export function ReviewActions({
  review: r,
  item,
  preview = false,
  edit,
  remove,
}: {
  review: Pick<Review, 'id' | 'liked' | 'mine' | 'likes'>
  item: Target
  preview?: boolean
  edit?: () => void
  remove?: () => void
}) {
  const { t, session, locale, main } = useCommunity()
  const [report, show] = useState(false)
  const [sharing, share] = useState(false)
  const [choice, set] = useState<boolean>()
  const liked = choice ?? r.liked
  const count = r.likes + Number(liked) - Number(r.liked)
  const { busy, error, run } = useWrite()
  const shareText = t('分享评价', 'Share review')
  const trigger = (
    <IconButton aria-label={t('更多操作', 'More actions')}>
      <DotsThreeIcon size={21} weight="bold" />
    </IconButton>
  )
  const label = liked ? t('取消点赞', 'Unlike') : t('点赞', 'Like')
  const heart = (
    <>
      <HeartIcon size={18} weight={liked ? 'fill' : 'regular'} aria-hidden />
      {count > 0 && count}
    </>
  )
  return (
    <>
      <div className={s.interactions}>
        {preview || r.mine || (main !== 'active' && !liked) ? (
          <span aria-label={t('点赞', 'Likes') + ' ' + count}>{heart}</span>
        ) : (
          <Button
            size="compact"
            variant="ghost"
            aria-label={label + ' ' + count}
            title={label}
            aria-pressed={liked}
            disabled={busy}
            onClick={() =>
              session
                ? void run(
                    { action: 'like', kind: item.kind, target: item.id, id: r.id, liked: !liked },
                    () => set(!liked),
                  )
                : signIn()
            }
          >
            {heart}
          </Button>
        )}
        {sharing ? (
          <SharePopover
            trigger={trigger}
            control={{ open: sharing, onOpenChange: share }}
            locale={locale}
            label={shareText}
            title={item.name + ' · ' + t('评价', 'Review') + ' · GoFurry'}
            url={new URL(targetURL(item, locale) + '?tab=reviews&review=' + r.id, location.origin).href}
          />
        ) : (
          <DropdownMenu trigger={trigger}>
            <MenuItem icon={<ShareNetworkIcon />} onClick={() => share(true)}>
              {shareText}
            </MenuItem>
            {!preview && !r.mine && main === 'active' && (
              <MenuItem tone="danger" icon={<FlagIcon />} onClick={() => (session ? show(true) : signIn())}>
                {t('举报评价', 'Report review')}
              </MenuItem>
            )}
            {r.mine && edit && (
              <MenuItem icon={<PencilSimpleIcon />} onClick={edit}>
                {t('编辑评价', 'Edit review')}
              </MenuItem>
            )}
            {r.mine && remove && (
              <MenuItem tone="danger" icon={<TrashIcon />} onClick={remove}>
                {t('删除评价', 'Delete review')}
              </MenuItem>
            )}
          </DropdownMenu>
        )}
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
      {[true, false].map(positive => (
        <Choice.Root
          inputRef={choiceInput}
          key={String(positive)}
          value={String(positive)}
          data-positive={positive}
        >
          <Attitude positive={positive} />
        </Choice.Root>
      ))}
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

const hasReviewText = (text: string) => /[^\p{White_Space}\p{Cf}]/u.test(text)

export function ReviewForm({
  form,
  detail,
  cancel,
  done,
  remove,
}: {
  form: ReturnType<typeof useReviewForm>
  detail: Detail
  cancel?: () => void
  done: (status: Review['status']) => void
  remove?: () => void
}) {
  const { t } = useCommunity()
  const { draft, own, set, busy, run } = form
  const hasBody = hasReviewText(draft.body)
  const size = Array.from(draft.body).length
  const submit = () =>
    void run<Pick<Review, 'status'>>(
      {
        action: 'save',
        ...detail,
        id: own?.id ?? '',
        revision: own?.revision ?? 0,
        ...draft,
        spoiler: detail.kind === 'game' && hasBody && draft.spoiler,
      },
      result => done(result.status),
    )
  return (
    <>
      <strong>
        {detail.kind === 'game'
          ? t('你推荐这款游戏吗？', 'Would you recommend this game?')
          : t('你推荐这个网站吗？', 'Would you recommend this site?')}
      </strong>
      <Recommendation
        disabled={busy}
        value={draft.positive}
        change={positive => set({ ...draft, positive })}
      />
      <Textarea
        hideLabel
        label={t('文字评价（选填）', 'Written review (optional)')}
        placeholder={t('分享你的体验（选填）', 'Share your experience (optional)')}
        rows={5}
        disabled={busy}
        value={draft.body}
        aria-invalid={size > 2000}
        onChange={e => {
          const body = e.target.value
          set({ ...draft, body, spoiler: hasReviewText(body) && draft.spoiler })
        }}
      />
      <div className={s.reviewMeta}>
        <small>{size} / 2000</small>
        {detail.kind === 'game' && hasBody && (
          <Checkbox
            label={t('包含剧透', 'Contains spoilers')}
            checked={draft.spoiler}
            disabled={busy}
            onCheckedChange={spoiler => set({ ...draft, spoiler })}
          />
        )}
      </div>
      <div className={s.reviewActions}>
        {remove && (
          <Button variant="ghost" className={s.remove} disabled={busy} onClick={remove}>
            {t('删除评价', 'Delete review')}
          </Button>
        )}
        {cancel && (
          <Button variant="ghost" disabled={busy} onClick={cancel}>
            {t('取消', 'Cancel')}
          </Button>
        )}
        <Button
          loading={busy}
          disabled={draft.positive === undefined || size > 2000 || (!!own && !form.dirty) || form.conflict}
          onClick={submit}
        >
          {own ? t('保存修改', 'Save changes') : t('发表评价', 'Publish review')}
        </Button>
      </div>
    </>
  )
}

export function DeleteReview({
  own,
  detail,
  cancel,
  done,
}: {
  own: Review
  detail: Detail
  cancel: () => void
  done: () => void
}) {
  const { t } = useCommunity()
  const { busy, error, run } = useWrite()
  return (
    <Dialog
      title={t('删除这条评价及其点赞？', 'Delete this review and its likes?')}
      closeLabel={t('关闭', 'Close')}
      control={{
        open: true,
        onOpenChange: open => {
          if (!open && !busy) cancel()
        },
      }}
      footer={
        <>
          <Button variant="ghost" disabled={busy} onClick={cancel}>
            {t('取消', 'Cancel')}
          </Button>
          <Button
            variant="danger"
            loading={busy}
            onClick={() =>
              void run({ action: 'delete', ...detail, id: own.id, revision: own.revision }, done)
            }
          >
            {t('确认删除', 'Confirm deletion')}
          </Button>
        </>
      }
    >
      {error}
    </Dialog>
  )
}

function Editor({ detail, own, done }: { detail: Detail; own: Review; done: () => void }) {
  const { t, zh, main } = useCommunity()
  const restricted = main !== 'active' || own.status === 'banned' || own.paused
  const [editing, edit] = useState(false)
  const [confirm, ask] = useState(false)
  const form = useReviewForm(own)
  function finish() {
    edit(false)
    ask(false)
    reviewChanged(detail.target)
    done()
  }
  return (
    <section className={s.personal}>
      {editing && !restricted ? (
        <ReviewForm
          form={form}
          detail={detail}
          cancel={() => {
            edit(false)
            form.reset()
          }}
          done={finish}
        />
      ) : (
        <>
          <div className={s.line}>
            <Attitude positive={own.positive} />
            {own.status !== 'published' && (
              <small>
                {statuses[own.status][zh ? 0 : 1]} {own.reason}
              </small>
            )}
          </div>
          <ReviewText key={own.revision} review={own} />
          <div className={s.actions}>
            <time dateTime={own.created}>{new Date(own.created).toLocaleDateString(zh ? 'zh' : 'en')}</time>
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
          </div>
          {confirm && <DeleteReview detail={detail} own={own} cancel={() => ask(false)} done={finish} />}
        </>
      )}
      {form.error}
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
      <Editor own={item} detail={{ kind: item.target.kind, target: item.target.id }} done={done} />
    </article>
  )
}
