import { ProfileBanner } from '../profile/banner'
import type { Cover } from '../profile/framing'
import profileStyles from '../profile/profile.module.scss'
import { useProfileRefresh } from './visibility'
import { MetricCards } from './metrics'
import { ChatTextIcon } from '@phosphor-icons/react/dist/ssr/ChatText'
import { ThumbsUpIcon } from '@phosphor-icons/react/dist/ssr/ThumbsUp'
import { ThumbsDownIcon } from '@phosphor-icons/react/dist/ssr/ThumbsDown'
import { useContext, useEffect, useState } from 'react'
import { StackIcon } from '@phosphor-icons/react/dist/ssr/Stack'
import { GlobeIcon } from '@phosphor-icons/react/dist/ssr/Globe'
import { GameControllerIcon } from '@phosphor-icons/react/dist/ssr/GameController'
import { accountPath } from '../../account/profile'
import { CurrentAccount } from '../../account/current'
import { useListLocation, useTicketOrigin } from '../account/location'
import { Tag } from '../ui/data-display'
import { AccountPages } from '../support-navigation'
import { EmptyState, ErrorState, LoadingRegion, Spinner } from '../ui/feedback'
import { TargetImage } from './target'
import { Link, createLink, useLocation } from '@tanstack/react-router'
import { ButtonLink } from '../ui/actions'
import { Switch } from '../ui/choices'
import {
  kinds,
  s,
  targetURL,
  useCommunity,
  useRead,
  useWrite,
  type Author,
  type Page,
  type Target,
} from './client'
import { PersonalReview, Filters, type Review } from './reviews'

const TicketLink = createLink(ButtonLink)

type Contribution = {
  ticket?: string
  kind: keyof typeof kinds
  accepted_at: string
  targets?: Target[]
  credit: boolean
}
type Credits = Page<Contribution> & {
  author: Author
  joined?: string
  bio?: string | null
  cover?: Cover | null
  history: boolean
  contributions_hidden?: boolean
  total: number
  all: number
  sites: number
  base: string
}

function Metrics({ data }: { data: Credits | ReviewPage }) {
  const { t } = useCommunity()
  return (
    <MetricCards
      variant={'yes' in data ? 'reviews' : 'contributions'}
      items={
        'yes' in data
          ? [
              { Icon: ChatTextIcon, name: t('全部评价', 'All reviews'), value: data.all },
              { Icon: ThumbsUpIcon, name: t('推荐', 'Recommended'), value: data.yes },
              { Icon: ThumbsDownIcon, name: t('不推荐', 'Not recommended'), value: data.all - data.yes },
            ]
          : [
              { Icon: StackIcon, name: t('全部贡献', 'Total'), value: data.all },
              { Icon: GlobeIcon, name: t('网站贡献', 'Sites'), value: data.sites },
              { Icon: GameControllerIcon, name: t('游戏贡献', 'Games'), value: data.all - data.sites },
            ]
      }
    />
  )
}

function CreditCard({ item, base }: { item: Contribution; base: string }) {
  const { t, zh, locale } = useCommunity()
  const origin = useTicketOrigin(useContext(CurrentAccount)?.entry.profile?.uid)
  const [credit, setCredit] = useState(item.credit)
  const { run, busy, error } = useWrite()
  return (
    <article className={s.record}>
      <div className={s.recordBody}>
        <Tag palette={item.kind.startsWith('site') ? 'teal' : 'violet'}>{kinds[item.kind][zh ? 0 : 1]}</Tag>

        {item.targets?.length ? (
          item.targets.map(x => (
            <Link key={x.id} to={targetURL(x, locale)} className={s.entity}>
              <TargetImage item={x} base={base} />
              {x.name}
            </Link>
          ))
        ) : (
          <small>{t('关联内容暂不可见', 'Linked content unavailable')}</small>
        )}
      </div>
      <div className={s.actions}>
        <time dateTime={item.accepted_at}>{new Date(item.accepted_at).toLocaleDateString(locale)}</time>
        <TicketLink
          variant="secondary"
          size="compact"
          to={accountPath(locale, 'tickets', item.ticket)}
          state={state => ({ ...state, ...origin })}
        >
          {t('查看工单', 'View ticket')}
        </TicketLink>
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

export function Contributions({ uid, preview = false }: { uid?: number; preview?: boolean }) {
  const { locale, t, zh } = useCommunity()
  const list = useListLocation('contributions')
  const [profilePage, setProfilePage] = useState(1)
  const page = uid ? profilePage : list.page
  function next(n: number, replace = false) {
    if (uid) setProfilePage(n)
    else list.go(n, replace)
  }
  const read = useRead<Credits>(
    uid
      ? { action: 'profile', uid, page: profilePage - 1 }
      : { action: 'contributions', kind: list.query.kind, page: list.index },
    preview,
  )
  const data = read.data ?? read.previous
  const busy = !read.data && !read.error
  useEffect(() => {
    if (read.data && !read.data.contributions_hidden && page > 1 && !read.data.items.length)
      next(Math.max(1, Math.ceil(read.data.total / 20)), true)
  }, [read.data, page])
  if (read.error) return <ErrorState title={read.error} />
  if (!data) return <LoadingRegion label={t('加载中', 'Loading')} />
  return (
    <>
      {uid ? (
        <>
          <ProfileBanner author={data.author} joined={data.joined} bio={data.bio} cover={data.cover} />
          {!data.contributions_hidden && (
            <>
              <h2>{t('公开贡献', 'Public contributions')}</h2>
              <div className={s.line}>
                <strong>
                  {t('贡献', 'Contributions')} {data.total}
                </strong>
                {t('网站', 'Sites')} {data.sites} · {t('游戏', 'Games')} {data.total - data.sites}
              </div>
            </>
          )}
        </>
      ) : (
        <Metrics data={data} />
      )}
      {!data.contributions_hidden && (
        <>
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
        </>
      )}
      {uid && data.history && (
        <>
          <h2>{t('公开评测', 'Written reviews')}</h2>
          <PersonalList uid={uid} preview={preview} />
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

export function PersonalList({ uid, preview = false, version }: { uid?: number; preview?: boolean; version?: number }) {
  const { t } = useCommunity()
  const list = useListLocation('reviews')
  const [historyPage, setPage] = useState(0)
  const page = uid ? historyPage : list.index
  const filter = uid ? 'all' : String(list.query.attitude ?? 'all')
  const kind = uid ? 'all' : String(list.query.kind ?? 'all')
  const ref = list.query.review
  function next(n: number, replace = false) {
    if (uid) setPage(n)
    else list.go(n + 1, replace)
  }
  const {
    data: current,
    previous,
    error,
    reload,
  } = useRead<ReviewPage>(
    {
      action: uid ? 'history' : 'mine',
      uid,
      page,
      kind: kind === 'all' ? '' : kind,
      positive: filter === 'all' ? undefined : filter === 'yes',
      id: !uid && ref ? ref : '',
    },
    preview,
    version,
  )
  const data = current ?? previous
  useEffect(() => {
    if (current && page && !current.items.length) next(Math.max(0, Math.ceil(current.total / 20) - 1), true)
  }, [current, page])
  return (
    <>
      {!uid && data && <Metrics data={data} />}
      {!uid && (
        <div className={s.attitudeFilter}>
          <Filters filter={filter} set={v => list.change({ attitude: v === 'all' ? undefined : v })} />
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
export function PersonalPage({ uid }: { uid: number }) {
  const { session, t, mode, locale } = useCommunity()
  const owner = useContext(CurrentAccount)?.entry.profile
  const own = owner?.uid === uid
  const preview = new URLSearchParams(useLocation().searchStr).get('preview') === 'visitor'
  const [version, refresh] = useState(0)
  useProfileRefresh(() => refresh(v => v + 1))
  return (
    <section
      key={[uid, session, mode, preview, version, owner?.display_name, owner?.avatar?.small].join('/')}
      className={s.page + ' ' + profileStyles.publicPage}
    >
      <div className={s.spread}>
        <h1>{t('个人主页', 'Profile')}</h1>
        {own && (
          <div className={s.line}>
            {preview && <small>{t('正在以访客视角查看', 'Viewing as a visitor')}</small>}
            <ButtonLink
              variant="secondary"
              size="compact"
              href={accountPath(locale, 'profile') + '?tab=public'}
            >
              {preview ? t('返回个人中心', 'Back to my account') : t('管理公开主页', 'Manage public profile')}
            </ButtonLink>
          </div>
        )}
      </div>
      <Contributions uid={uid} preview={preview} />
    </section>
  )
}
