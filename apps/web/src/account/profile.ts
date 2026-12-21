import type { Locale } from '../locale-path'
import type { AvatarImages } from './avatar'

export type Profile = {
  uid: number
  display_name: string | null
  avatar: AvatarImages | null
  created_at: string
  can_change_display_name: boolean
  next_display_name_change_at: string | null
}

export type AccountEntry = {
  profile: Profile | null
  checking?: boolean
  onSignIn: () => void
  onAccount: () => void
}

export const accountText = {
  en: { menu: 'User menu', login: 'Sign in', account: 'My account', preferences: 'Preferences', copy: 'Copy UID', copied: 'UID copied', failed: 'Could not copy UID', checking: 'Checking sign-in' },
  zh: { menu: '用户菜单', login: '登录', account: '个人中心', preferences: '偏好设置', copy: '复制 UID', copied: '已复制 UID', failed: '无法复制 UID', checking: '正在检查登录状态' },
}

export function displayName(profile: Profile, locale: Locale) {
  return profile.display_name ?? (locale === 'zh' ? '用户 ' : 'User ') + profile.uid
}
