import { useState } from 'react'
import { useLocation } from '@tanstack/react-router'
import { Button } from '../ui/actions'
import { Checkbox } from '../ui/choices'
import { SelectField } from '../ui/picker-fields'
import {
  choices,
  kinds,
  Login,
  s,
  targetURL,
  useCommunity,
  useRead,
  useWrite,
  AuthorLabel,
  type Author,
  type Page,
  type Settings,
  type Target,
} from './client'
import { PersonalReview, Filters, type Review } from './reviews'

export function CommunitySettings({ uid }: { uid: number }) {
  const { root, session, t } = useCommunity()
  const { data, error } = useRead<Settings>(session ? { action: 'settings' } : null)
  return (
    <section id="privacy" className={s.stack}>
      <div className={s.line}>
        <a href={root + '/my-reviews'}>{t('我的评价', 'My reviews')}</a>
        <a href={root + '/contributions'}>{t('我的贡献', 'My contributions')}</a>
        <a href={root + '/users/' + uid}>{t('我的公开页', 'My public profile')}</a>
      </div>
      <h2>{t('社区隐私', 'Community privacy')}</h2>
      {error && <p role="alert">{error}</p>}
      {data && <Preferences key={session} initial={data} />}
    </section>
  )
}
function Preferences({ initial }: { initial: Settings }) {
  const { t } = useCommunity()
  const [values, change] = useState(initial)
  const { run, busy, error } = useWrite()
  const [saved, save] = useState(false)
  const { profile, history, credit, likes } = values
  return (
    <>
      {initial.limit && (
        <p>
          {t('社区互动受限 · ', 'Community access limited · ')}
          {initial.limit}
        </p>
      )}
      {(['profile', 'history', 'credit', 'likes'] as const).map((k, i) => (
        <Checkbox
          key={k}
          checked={values[k]}
          disabled={busy || (k === 'history' && !profile)}
          onCheckedChange={(v) => {
            change({ ...values, [k]: v })
            save(false)
          }}
          label={
            [
              t('公开个人主页', 'Public profile'),
              t('在公开主页展示文字评测历史', 'Include written reviews on my profile'),
              t('新投稿默认公开署名', 'Credit me publicly by default on new submissions'),
              t('接收评测点赞通知', 'Notify me about review likes'),
            ][i]
          }
        />
      ))}
      <small>
        {t(
          '关闭主页不会移除详情页的评测和已有署名。可在我的贡献中逐条调整署名。',
          'A private profile keeps individual reviews and credits on detail pages. Manage credits under My contributions.',
        )}
      </small>
      <div className={s.line}>
        <Button
          variant="secondary"
          loading={busy}
          onClick={() =>
            void run({ action: 'preferences', profile, history, credit, likes }, () => save(true))
          }
        >
          {t('保存隐私设置', 'Save privacy settings')}
        </Button>
        {saved && <span role="status">{t('已保存', 'Saved')}</span>}
      </div>
      {error}
    </>
  )
}

function Pager({ page, more, next }: { page: number; more: boolean; next: (page: number) => void }) {
  const { t } = useCommunity()
  return page || more ? (
    <div className={s.line}>
      <Button variant="secondary" disabled={!page} onClick={() => next(page - 1)}>
        {t('上一页', 'Previous')}
      </Button>
      {page + 1}
      <Button variant="secondary" disabled={!more} onClick={() => next(page + 1)}>
        {t('下一页', 'Next')}
      </Button>
    </div>
  ) : null
}
type Contribution = {
  ticket?: string
  kind: keyof typeof kinds
  accepted_at: string
  targets?: Target[]
  credit: boolean
}
function Contributions({ uid }: { uid?: number }) {
  const { root, locale, t, zh } = useCommunity()
  const [page, next] = useState(0)
  const { data, error, reload } = useRead<
    Page<Contribution> & { author: Author; history: boolean; total: number; sites: number }
  >({ action: uid ? 'profile' : 'contributions', uid, page })
  const op = useWrite()
  if (error) return <p role="alert">{error}</p>
  if (!data) return null
  return (
    <>
      {uid ? (
        <>
          <AuthorLabel user={data.author} />
          <span>
            UID {uid} · {data.author.tier.toUpperCase()}
          </span>
          <h2>{t('公开贡献', 'Public contributions')}</h2>
        </>
      ) : (
        <a href={root + '/submit'}>{t('提交内容', 'Submit content')}</a>
      )}
      <div className={s.line}>
        <strong>
          {t('贡献', 'Contributions')} {data.total}
        </strong>
        {t('网站', 'Sites')} {data.sites} · {t('游戏', 'Games')} {data.total - data.sites}
      </div>
      {op.error}
      {data.items.map((r, i) => (
        <article className={s.entry} key={r.ticket ?? i}>
          <div className={s.spread}>
            <strong>{kinds[r.kind][zh ? 0 : 1]}</strong>
            <time>{new Date(r.accepted_at).toLocaleDateString(locale)}</time>
          </div>
          <div className={s.line}>
            {r.targets?.map((x) => (
              <a key={x.id} href={targetURL(x, locale)}>
                {x.name}
              </a>
            )) ?? t('关联内容暂不可见', 'Linked content unavailable')}
          </div>
          {r.ticket && (
            <div className={s.spread}>
              <a href={root + '/support/tickets/' + r.ticket}>{t('查看投稿工单', 'View submission')}</a>
              <Checkbox
                disabled={op.busy}
                label={t('公开署名', 'Public credit')}
                checked={r.credit}
                onCheckedChange={(v) => void op.run({ action: 'credit', id: r.ticket, credit: v }, reload)}
              />
            </div>
          )}
        </article>
      ))}
      <Pager page={page} next={next} more={data.more} />
      {uid && data.history && (
        <>
          <h2>{t('公开评测', 'Written reviews')}</h2>
          <PersonalList uid={uid} />
        </>
      )}
    </>
  )
}
function PersonalList({ uid }: { uid?: number }) {
  const { t, zh } = useCommunity()
  const [filter, set] = useState('all'),
    [kind, choose] = useState('all'),
    [page, next] = useState(0)
  const ref = new URLSearchParams(useLocation().searchStr).get('review')
  const { data, error, reload } = useRead<Page<Review & { target: Target }>>({
    action: uid ? 'history' : 'mine',
    uid,
    page,
    kind: kind === 'all' ? '' : kind,
    positive: filter === 'all' ? undefined : filter === 'yes',
    id: !uid && ref && /^[a-z0-9]{16}$/.test(ref) ? ref : '',
  })
  return (
    <>
      {!uid && (
        <div className={s.tools}>
          <SelectField
            value={kind}
            label={t('内容类型', 'Content type')}
            options={choices({ all: ['全部', 'All'], site: ['网站', 'Sites'], game: ['游戏', 'Games'] }, zh)}
            onValueChange={(v) => {
              next(0)
              choose(v ?? 'all')
            }}
          />
          <Filters
            filter={filter}
            set={(v) => {
              set(v)
              next(0)
            }}
          />
        </div>
      )}
      {error && <p role="alert">{error}</p>}
      {data && (
        <>
          {!uid && ref && page === 0 && kind === 'all' && filter === 'all' && data.items[0]?.id !== ref && (
            <p role="status">{t('这条评价已不可用。', 'This rating is no longer available.')}</p>
          )}
          {!data.items.length && <p>{t('暂无可见评价', 'No visible reviews')}</p>}
          {data.items.map((item) => (
            <PersonalReview key={item.id} history={!!uid} item={item} done={reload} />
          ))}
          <Pager page={page} next={next} more={data.more} />
        </>
      )}
    </>
  )
}
export function PersonalPage({ uid, reviews }: { uid?: number; reviews?: boolean }) {
  const { session, t, mode } = useCommunity()
  return (
    <section key={[uid, session, mode].join('/')} className={s.page}>
      <h1>
        {uid
          ? t('个人主页', 'Profile')
          : reviews
            ? t('我的评价', 'My reviews')
            : t('我的贡献', 'My contributions')}
      </h1>
      {!uid && !session ? <Login /> : reviews ? <PersonalList /> : <Contributions uid={uid} />}
    </section>
  )
}
