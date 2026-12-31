import { AccountUID } from '../../account/menu'
import type { Profile, ProductTier } from '../../account/profile'
import type { Locale } from '../../locale-path'
import { Tag } from '../ui/data-display'
import s from './overview.module.scss'

export function date(value: string, locale: Locale, precise = false) {
  return new Intl.DateTimeFormat(locale === 'zh' ? 'zh-CN' : 'en', {
    dateStyle: 'long', timeStyle: precise ? 'short' : undefined,
  }).format(new Date(value))
}

const tiers = { free: 'Free', go: 'Go', plus: 'Plus', pro: 'Pro' }
const palettes = { free: undefined, go: 'blue', plus: 'violet', pro: 'amber' } as const
export function MembershipBadge({
  tier,
  publicView = false,
}: {
  tier: ProductTier | null
  publicView?: boolean
}) {
  if (!tier || (publicView && tier === 'free')) return null
  return <Tag palette={palettes[tier]}>{tiers[tier]}</Tag>
}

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
            {date(profile.created_at, locale)}
          </time>
        </dd>
      </div>
      {profile.membership && (
        <div>
          <dt>{zh ? '会员身份' : 'Membership'}</dt>
          <dd>
            <MembershipBadge tier={profile.membership.effective_tier} />
          </dd>
        </div>
      )}
    </dl>
  )
}
