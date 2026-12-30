import { useContext } from 'react'
import { createLink } from '@tanstack/react-router'
import { CurrentAccount } from '../../account/current'
import { accountPath, displayName, type Profile } from '../../account/profile'
import { Avatar } from '../../account/avatar'
import { AccountUID } from '../../account/menu'
import { usePreferences } from '../../preferences'
import { ButtonLink } from '../ui/actions'
import type { Locale } from '../../locale-path'
import s from './overview.module.scss'

const Navigate = createLink(ButtonLink)
const tiers = { free: 'Free', go: 'Go', plus: 'Plus', pro: 'Pro' }

export function IdentityDetails({ profile, locale }: { profile: Profile; locale: Locale }) {
  const zh = locale === 'zh'
  return (
    <dl className={s.details}>
      <div>
        <dt>{zh ? '用户编号' : 'User ID'}</dt>
        <dd>
          <AccountUID locale={locale} uid={profile.uid} />
        </dd>
      </div>
      <div>
        <dt>{zh ? '加入时间' : 'Joined'}</dt>
        <dd>
          <time dateTime={profile.created_at}>
            {new Date(profile.created_at).toLocaleDateString(zh ? 'zh-CN' : 'en', { dateStyle: 'long' })}
          </time>
        </dd>
      </div>
      {profile.membership && (
        <div>
          <dt>{zh ? '会员身份' : 'Membership'}</dt>
          <dd>{tiers[profile.membership.effective_tier]}</dd>
        </div>
      )}
    </dl>
  )
}
export function Overview() {
  const { entry } = useContext(CurrentAccount)!
  const profile = entry.profile!
  const { locale } = usePreferences()
  const zh = locale === 'zh'
  return (
    <div className={s.overview}>
      <div className={s.intro}>
        <Avatar size={96} avatar={profile.avatar} shape="soft-square" />
        <div>
          <h2>{displayName(profile, locale)}</h2>
          <div className={s.actions}>
            <Navigate to={accountPath(locale, 'profile')} size="compact" variant="secondary">
              {zh ? '编辑资料' : 'Edit profile'}
            </Navigate>
            <Navigate
              to={accountPath(locale, 'profile')}
              search={{ tab: 'public' }}
              size="compact"
              variant="ghost"
            >
              {zh ? '管理公开主页' : 'Manage public profile'}
            </Navigate>
          </div>
        </div>
      </div>
      <IdentityDetails profile={profile} locale={locale} />
    </div>
  )
}
