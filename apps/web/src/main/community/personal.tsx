import { ChatTextIcon } from '@phosphor-icons/react/dist/ssr/ChatText'
import { ThumbsUpIcon } from '@phosphor-icons/react/dist/ssr/ThumbsUp'
import { ThumbsDownIcon } from '@phosphor-icons/react/dist/ssr/ThumbsDown'
import { useEffect, useState } from 'react'
import { StackIcon } from '@phosphor-icons/react/dist/ssr/Stack'
import { GlobeIcon } from '@phosphor-icons/react/dist/ssr/Globe'
import { GameControllerIcon } from '@phosphor-icons/react/dist/ssr/GameController'
import { PlusIcon } from '@phosphor-icons/react/dist/ssr/Plus'
import { Tag } from '../ui/data-display'
import { AccountPages } from '../support-navigation'
import { EmptyState, ErrorState, LoadingRegion, Spinner } from '../ui/feedback'
import { TargetImage } from './target'
import { useLocation, useNavigate } from '@tanstack/react-router'
import { Button, ButtonLink } from '../ui/actions'
import { Checkbox, Switch } from '../ui/choices'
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
      {error && <ErrorState title={error} />}
      {!data && !error && <LoadingRegion label={t('加载中', 'Loading')} />}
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
          onCheckedChange={v => {
            change({ ...values, [k]: v })
            save(false)
          }}
          label={
            [
              t('公开个人主页', 'Public profile'),
              t('在公开主页展示文字评测历史', 'Include written reviews on my profile'),
              t('新投稿默认公开署名', 'Credit me publicly by default on new submissions'),
              t('接收评测点赞消息', 'Messages about review likes'),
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

type Contribution = {
  ticket?: string
  kind: keyof typeof kinds
  accepted_at: string
  targets?: Target[]
  credit: boolean
}
type Credits = Page<Contribution> & {
  author: Author
  history: boolean
  total: number
  sites: number
  base: string
}

function Metrics({ data }: { data: Credits | ReviewPage }) {
  const { t } = useCommunity()
  return (
    <div className={s.metrics} data-reviews={'yes' in data || undefined}>
      {('yes' in data
        ? [
            { Icon: ChatTextIcon, name: t('全部评价', 'All reviews'), value: data.all },
            { Icon: ThumbsUpIcon, name: t('推荐', 'Recommended'), value: data.yes },
            { Icon: ThumbsDownIcon, name: t('不推荐', 'Not recommended'), value: data.all - data.yes },
          ]
        : [
            { Icon: StackIcon, name: t('全部贡献', 'Total'), value: data.total },
            { Icon: GlobeIcon, name: t('网站贡献', 'Sites'), value: data.sites },
            { Icon: GameControllerIcon, name: t('游戏贡献', 'Games'), value: data.total - data.sites },
          ]
      ).map(({ Icon, name, value }) => (
        <div key={name}>
          <Icon size={22} aria-hidden />
          <span>{name}</span>
          <strong>{value}</strong>
        </div>
      ))}
    </div>
  )
}

function CreditCard({ item, base }: { item: Contribution; base: string }) {
  const { t, zh, locale, root } = useCommunity()
  const [credit, setCredit] = useState(item.credit)
  const { run, busy, error } = useWrite()
  return (
    <article className={s.record}>
      <div className={s.recordBody}>
        <Tag palette={item.kind.startsWith('site') ? 'teal' : 'violet'}>{kinds[item.kind][zh ? 0 : 1]}</Tag>

        {item.targets?.length ? (
          item.targets.map(x => (
            <a key={x.id} href={targetURL(x, locale)} className={s.entity}>
              <TargetImage item={x} base={base} />
              {x.name}
            </a>
          ))
        ) : (
          <small>{t('关联内容暂不可见', 'Linked content unavailable')}</small>
        )}
      </div>
      <div className={s.actions}>
        <time dateTime={item.accepted_at}>{new Date(item.accepted_at).toLocaleDateString(locale)}</time>
        <ButtonLink variant="secondary" size="compact" href={root + '/support/tickets/' + item.ticket}>
          {t('查看工单', 'View ticket')}
        </ButtonLink>
        <Switch
          compact
          label={t('公开署名', 'Public credit')}
          checked={credit}
          disabled={busy}
          onCheckedChange={next =>
            void run({ action: 'credit', id: item.ticket, credit: next }, () => setCredit(next))
          }
        />
      </div>
      {error}
    </article>
  )
}

function Contributions({ uid }: { uid?: number }) {
  const { root, locale, t, zh } = useCommunity()
  const navigate = useNavigate()
  const requested = Number(new URLSearchParams(useLocation().searchStr).get('page'))
  const [profilePage, setProfilePage] = useState(1)
  const page = uid
    ? profilePage
    : Number.isSafeInteger(requested) && requested > 0 && requested <= 100000
      ? requested
      : 1
  function next(n: number) {
    if (uid) setProfilePage(n)
    else void navigate({ to: '.', search: n > 1 ? { page: n } : {}, resetScroll: false })
  }
  const read = useRead<Credits>({ action: uid ? 'profile' : 'contributions', uid, page: page - 1 })
  const data = read.data ?? read.previous
  const busy = !read.data && !read.error
  useEffect(() => {
    if (read.data && page > 1 && !read.data.items.length) next(Math.max(1, Math.ceil(read.data.total / 20)))
  }, [read.data, page])
  if (read.error) return <ErrorState title={read.error} />
  if (!data) return <LoadingRegion label={t('加载中', 'Loading')} />
  return (
    <>
      {uid ? (
        <>
          <AuthorLabel user={data.author} />
          <span>
            UID {uid} · {data.author.tier.toUpperCase()}
          </span>
          <h2>{t('公开贡献', 'Public contributions')}</h2>
          <div className={s.line}>
            <strong>
              {t('贡献', 'Contributions')} {data.total}
            </strong>
            {t('网站', 'Sites')} {data.sites} · {t('游戏', 'Games')} {data.total - data.sites}
          </div>
        </>
      ) : (
        <Metrics data={data} />
      )}
      <div className={s.records} aria-busy={busy}>
        {busy && <Spinner label={t('加载中', 'Loading')} />}
        {!data.total && <EmptyState title={t('暂无贡献', 'No contributions yet')} />}
        {data.items.map((r, i) =>
          r.ticket ? (
            <CreditCard key={r.ticket} item={r} base={data.base} />
          ) : (
            <article className={s.entry} key={i}>
              <div className={s.spread}>
                <strong>{kinds[r.kind][zh ? 0 : 1]}</strong>
                <time>{new Date(r.accepted_at).toLocaleDateString(locale)}</time>
              </div>
              <div className={s.line}>
                {r.targets?.map(x => (
                  <a key={x.id} href={targetURL(x, locale)}>
                    {x.name}
                  </a>
                ))}
              </div>
            </article>
          ),
        )}
      </div>
      <AccountPages page={page} total={data.total} busy={busy} go={next} />
      {uid && data.history && (
        <>
          <h2>{t('公开评测', 'Written reviews')}</h2>
          <PersonalList uid={uid} />
        </>
      )}
    </>
  )
}
type ReviewPage = Page<Review & { target: Target }> & {
  all: number
  yes: number
  total: number
  base: string
}

function PersonalList({ uid }: { uid?: number }) {
  const { t, zh } = useCommunity()
  const [filter, set] = useState('all'),
    [kind, choose] = useState('all'),
    [page, next] = useState(0)
  const ref = new URLSearchParams(useLocation().searchStr).get('review')
  const {
    data: current,
    previous,
    error,
    reload,
  } = useRead<ReviewPage>({
    action: uid ? 'history' : 'mine',
    uid,
    page,
    kind: kind === 'all' ? '' : kind,
    positive: filter === 'all' ? undefined : filter === 'yes',
    id: !uid && ref && /^[a-z0-9]{16}$/.test(ref) ? ref : '',
  })
  const data = current ?? previous
  useEffect(() => {
    if (current && page && !current.items.length) next(Math.max(0, Math.ceil(current.total / 20) - 1))
  }, [current, page])
  return (
    <>
      {!uid && data && <Metrics data={data} />}
      {!uid && (
        <div className={s.tools}>
          <SelectField
            value={kind}
            label={t('内容类型', 'Content type')}
            options={choices({ all: ['全部', 'All'], site: ['网站', 'Sites'], game: ['游戏', 'Games'] }, zh)}
            onValueChange={v => {
              next(0)
              choose(v ?? 'all')
            }}
          />
          <Filters
            filter={filter}
            set={v => {
              set(v)
              next(0)
            }}
          />
        </div>
      )}
      {error && <ErrorState title={error} />}
      {!data && !error && <LoadingRegion label={t('加载中', 'Loading')} />}
      {data && (
        <>
          {!uid && ref && page === 0 && kind === 'all' && filter === 'all' && data.items[0]?.id !== ref && (
            <p role="status">{t('这条评价已不可用。', 'This rating is no longer available.')}</p>
          )}
          {!data.items.length && <EmptyState title={t('暂无可见评价', 'No visible reviews')} />}
          <div className={s.records} aria-busy={!current}>
            {!current && <Spinner label={t('加载中', 'Loading')} />}
            {data.items.map(item => (
              <PersonalReview
                base={data.base}
                key={item.id + item.revision}
                history={!!uid}
                item={item}
                done={reload}
              />
            ))}
          </div>
          <AccountPages page={page + 1} go={n => next(n - 1)} total={data.total} busy={!current} />
        </>
      )}
    </>
  )
}
export function PersonalPage({ uid, reviews }: { uid?: number; reviews?: boolean }) {
  const { session, t, mode, root } = useCommunity()
  return (
    <section key={[uid, session, mode].join('/')} className={s.page}>
      <header className={s.pageHeader}>
        <h1>
          {uid
            ? t('个人主页', 'Profile')
            : reviews
              ? t('我的评价', 'My reviews')
              : t('我的贡献', 'My contributions')}
        </h1>
        {!uid && !reviews && (
          <ButtonLink href={root + '/submit'}>
            <PlusIcon size={16} aria-hidden />
            {t('提交内容', 'Submit content')}
          </ButtonLink>
        )}
      </header>
      {!uid && !session ? <Login /> : reviews ? <PersonalList /> : <Contributions uid={uid} />}
    </section>
  )
}
