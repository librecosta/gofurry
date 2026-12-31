import { useContext, type ReactNode } from 'react'
import { createLink } from '@tanstack/react-router'
import { ArrowUpRightIcon } from '@phosphor-icons/react/dist/ssr/ArrowUpRight'
import { ChatTextIcon } from '@phosphor-icons/react/dist/ssr/ChatText'
import { HandHeartIcon } from '@phosphor-icons/react/dist/ssr/HandHeart'
import { TicketIcon } from '@phosphor-icons/react/dist/ssr/Ticket'
import { LockSimpleIcon } from '@phosphor-icons/react/dist/ssr/LockSimple'
import { CurrentAccount } from '../../account/current'
import { accountPath, displayName } from '../../account/profile'
import { AccountUID } from '../../account/menu'
import { Button, ButtonLink } from '../ui/actions'
import { ErrorState, Skeleton } from '../ui/feedback'
import { useCommunity, useRead, type Settings } from '../community/client'
import { Relations, useFollowSync, type Counts } from '../profile/relations'
import { MetricCards } from '../community/metrics'
import { date, MembershipBadge } from './membership'
import { StoragePanel } from './storage'
import { publicPath, useProfileRefresh, useReviewStatsRefresh } from '../community/visibility'
import s from './overview.module.scss'

const Navigate = createLink(ButtonLink)
type Stats = Counts & {
  reviews: { total: number; recommended: number }
  contributions: { total: number; sites: number }
  tickets: { total: number; active: number; waiting: number }
}

function Community() {
  const { locale, t } = useCommunity()
  const { data, error, reload } = useRead<Stats>({ action: 'overview' })
  const notify = useFollowSync(reload)
  useReviewStatsRefresh(reload)
  if (error || (data && (!data.reviews || !data.contributions || !data.tickets)))
    return (
      <ErrorState
        title={t('无法加载社区统计', 'Could not load community statistics')}
        action={
          <Button variant="secondary" onClick={reload}>
            {t('重试', 'Retry')}
          </Button>
        }
      />
    )
  if (!data)
    return (
      <div aria-busy="true">
        <Skeleton className={s.loading} />
      </div>
    )
  const { reviews: r, contributions: c, tickets: q } = data
  const n = (value: number) => value.toLocaleString(locale)
  const detail = q.waiting
    ? t(n(q.waiting) + ' 条等待回复', n(q.waiting) + ' awaiting your reply')
    : q.active
      ? t(n(q.active) + ' 条处理中', n(q.active) + ' in progress')
      : q.total
        ? t('暂无待处理工单', 'No open tickets')
        : t('暂无工单', 'No tickets yet')
  return (
    <div>
      <MetricCards
        variant="overview"
        items={[
          {
            Icon: ChatTextIcon,
            name: t('我的评价', 'My reviews'),
            value: r.total,
            to: accountPath(locale, 'reviews'),
            detail: t(
              '推荐 ' + n(r.recommended) + ' · 不推荐 ' + n(r.total - r.recommended),
              n(r.recommended) + ' recommended · ' + n(r.total - r.recommended) + ' not recommended',
            ),
          },
          {
            Icon: HandHeartIcon,
            name: t('我的贡献', 'My contributions'),
            value: c.total,
            to: accountPath(locale, 'contributions'),
            detail: t(
              '网站 ' + n(c.sites) + ' · 游戏 ' + n(c.total - c.sites),
              'Sites ' + n(c.sites) + ' · Games ' + n(c.total - c.sites),
            ),
          },
          {
            Icon: TicketIcon,
            name: t('我的工单', 'My tickets'),
            value: q.total,
            to: accountPath(locale, 'tickets'),
            detail,
          },
        ]}
      />
      <Relations notify={notify} counts={data} />
    </div>
  )
}
export function Overview({ photo }: { photo: ReactNode }) {
  const { entry } = useContext(CurrentAccount)!
  const profile = entry.profile!
  const { locale, t } = useCommunity()
  const { data, reload } = useRead<Settings>({ action: 'settings' })
  useProfileRefresh(reload)
  return (
    <div className={s.overview}>
      <div className={s.intro}>
        {photo}
        <div className={s.identity}>
          <div className={s.name}>
            <h2>{displayName(profile, locale)}</h2>
            <MembershipBadge tier={profile.membership.effective_tier} />
          </div>
          <AccountUID locale={locale} uid={profile.uid} />
          <time dateTime={profile.created_at}>
            {t('加入于 ', 'Joined ')}
            {date(profile.created_at, locale)}
          </time>
        </div>
        <div className={s.actions}>
          <Navigate to={accountPath(locale, 'profile')} size="compact" variant="secondary">
            {t('编辑资料', 'Edit profile')}
          </Navigate>
          {data?.profile && profile.services?.main !== 'banned' ? (
            <ButtonLink
              size="compact"
              variant="ghost"
              href={publicPath(locale, profile.uid)}
              target="_blank"
              rel="noopener noreferrer"
            >
              {t('查看主页', 'View profile')}
              <ArrowUpRightIcon size={15} />
            </ButtonLink>
          ) : (
            <Navigate
              to={accountPath(locale, 'profile')}
              search={{ tab: 'public' }}
              size="compact"
              variant="ghost"
            >
              {data && !data.profile && <LockSimpleIcon size={15} aria-label={t('未公开', 'Private')} />}
              {t('管理主页', 'Manage profile')}
            </Navigate>
          )}
        </div>
      </div>
      <section className={s.stats}>
        <h2>{t('我的社区', 'My community')}</h2>
        <Community />
      </section>
      <StoragePanel />
    </div>
  )
}
