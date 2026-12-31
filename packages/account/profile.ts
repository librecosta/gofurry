type Locale = 'en' | 'zh'
export type AvatarImages = { small: string; medium: string; large: string }

export type ProductTier = 'free' | 'go' | 'plus' | 'pro'
export type EcosystemTier = 'none' | 'go' | 'plus' | 'pro'
export type Membership = {
  product_tier: ProductTier
  ecosystem_tier: EcosystemTier
  effective_tier: ProductTier
}

export type Profile = {
  services?: Record<'main' | 'workspace' | 'start', 'active' | 'frozen' | 'banned'> & {
    avatar_hidden: boolean
    name_hidden: boolean
  }
  membership: Membership
  uid: number
  display_name: string | null
  avatar: AvatarImages | null
  created_at: string
  can_change_display_name: boolean
  next_display_name_change_at: string | null
}

export type AccountState = { kind: 'signed'; profile: Profile } | { kind: 'recover'; closureAt: string }
  | { kind: 'guest' | 'expired' | 'checking' | 'error'; reason?: 'offline' | 'issuer' }

export type AccountEntry = {
  session?: string
  profile: Profile | null
  checking?: boolean
  retry?: boolean
  recovery?: boolean
  onSignIn: () => void
  onAccount: () => void
}

export const accountText = {
  en: { menu: 'User menu', retry: 'Retry', login: 'Sign in', account: 'My account', workspace: 'Workspace', preferences: 'Preferences', copy: 'Copy UID', copied: 'UID copied', failed: 'Could not copy UID', checking: 'Checking sign-in' },
  zh: { menu: '用户菜单', retry: '重试', login: '登录', account: '个人中心', workspace: '工作空间', preferences: '偏好设置', copy: '复制 UID', copied: '已复制 UID', failed: '无法复制 UID', checking: '正在检查登录状态' },
}

export function displayName(profile: Profile, locale: Locale) {
  return profile.display_name ?? (locale === 'zh' ? '用户 ' : 'User ') + profile.uid
}

export function entryLabel(entry: AccountEntry, locale: Locale) {
  const text = accountText[locale]
  return entry.retry ? text.retry : entry.recovery ? text.account : text.login
}

export type AccountSection = 'overview' | 'profile' | 'reviews' | 'contributions' | 'tickets' | 'preferences' | 'security'
export function accountPath(locale: Locale, section: AccountSection = 'overview', ticket?: string) {
  const root = (locale === 'zh' ? '/zh' : '') + '/account'
  return root + (section === 'overview' ? '' : '/' + section) + (ticket ? '/' + ticket : '')
}

export function guestTicketPath(locale: Locale, id: string) {
  return (locale === 'zh' ? '/zh' : '') + '/support/tickets/' + id
}
