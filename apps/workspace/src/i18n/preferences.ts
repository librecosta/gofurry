import { useLayoutEffect, useState } from 'react'

export const languages = { en: 'English', zh: '简体中文' }
export type Locale = keyof typeof languages
export type ScrollBehavior = 'pinned' | 'compact'
export type Theme = 'system' | 'light' | 'dark'

export const copy = {
  en: {
    settings: 'Workspace settings', general: 'General', storage: 'Storage', restore:'Restore defaults',
    workspace: 'Workspace', brand: 'GoFurry Workspace', main: 'Main', start: 'Start', products: 'GoFurry apps',
    navigation: 'Navigation', collapse: 'Collapse sidebar', expand: 'Expand sidebar', close: 'Close', appearance: 'Appearance', language: 'Language',
    system: 'System', light: 'Light', dark: 'Dark', back: 'Back to overview', gallery: 'Gallery',
    workspaceOverview: 'Overview', privateGallery: 'Private gallery', galleryHint: 'Manage images, folders and tags.',
    scrollBehavior: 'Scroll behavior', pinned: 'Pinned', compact: 'Compact',
    pinnedHint: 'Keep the title and toolbar visible while scrolling.',
    compactHint: 'Hide the title on scroll and keep the toolbar visible.',
    empty: 'Your gallery is empty', hint: 'Upload images to start organizing your private gallery.',
    checking: 'Checking your account…', guest: 'Sign in to Workspace', guestHint: 'Use your GoFurry account to access your workspace.',
    expired: 'Your session has expired', recover: 'Your account is pending closure',
    recoveryHint: 'Go to your account to cancel closure and regain access.',
    error: 'Account service unavailable', issuer: 'Sign-in is temporarily unavailable', offline: 'You’re offline',
    uid: 'UID', logout: 'Sign out', uncertain: 'Could not confirm sign-out. Check your account and try again.',
  },
  zh: {
    settings:'工作台设置',general:'通用',storage:'存储空间',restore:'恢复默认',
    workspace: 'Workspace', brand: 'GoFurry Workspace', main: '主站', start: '起始页', products: 'GoFurry 应用',
    navigation: '导航', collapse: '收起侧栏', expand: '展开侧栏', close: '关闭', appearance: '外观', language: '语言',
    system: '系统', light: '浅色', dark: '深色', back: '返回工作台概览', gallery: '图库',
    privateGallery: '私人图库', galleryHint: '管理图片、文件夹和标签。', workspaceOverview: '工作台概览',
    scrollBehavior: '滚动布局', pinned: '固定标题', compact: '滚动收起',
    pinnedHint: '滚动时保留页面标题和工具栏。', compactHint: '向下滚动时收起标题，保留工具栏。',
    empty: '图库还是空的', hint: '上传图片，开始整理你的私人图库。',
    checking: '正在检查账户…', guest: '登录工作台', guestHint: '使用 GoFurry 账户访问你的工作台。',
    expired: '会话已过期，请重新登录', recover: '账户正在注销中',
    recoveryHint: '前往个人中心取消注销后，即可重新访问工作台。',
    error: '账户服务暂时不可用', issuer: '登录服务暂时不可用', offline: '网络连接已断开',
    uid: 'UID', logout: '退出登录', uncertain: '暂时无法确认退出状态，请检查账户后重试。',
  },
}

export function read(key: string) {
  try { return localStorage.getItem(key) } catch { return null }
}

export function save(key: string, value: string) {
  try { localStorage.setItem(key, value) } catch { /* Keep the in-memory choice. */ }
}

export const defaultLanguage = (): Locale => typeof navigator !== 'undefined' && navigator.language.toLowerCase().startsWith('zh') ? 'zh' : 'en'
export function usePreferences(scope: 'app' | 'lab' = 'app', pageLocale?: Locale) {
  const prefix = scope === 'lab' ? 'gofurry.workspace.lab.' : 'gofurry.workspace.'
  const [preferred, setLocale] = useState<Locale>(() => {
    const saved = read(prefix + 'locale')
    if (saved === 'en' || saved === 'zh') return saved
    return defaultLanguage()
  })
  const locale = pageLocale ?? preferred
  const [theme, setTheme] = useState<Theme>(() => {
    const current = read(prefix + 'theme')
    return current === 'light' || current === 'dark' ? current : 'system'
  })
  const [scrollBehavior, setScrollBehavior] = useState<ScrollBehavior>(() =>
    read(prefix + 'scrollBehavior') === 'pinned' ? 'pinned' : 'compact',
  )
  const [collapsed, setCollapsed] = useState(() => read(prefix + 'sidebar') === 'collapsed')
  useLayoutEffect(() => {
    document.documentElement.lang = locale === 'zh' ? 'zh-CN' : 'en'
    document.documentElement.dataset.theme = theme
  }, [locale, theme])
  return {
    locale, theme, collapsed, scrollBehavior,
    changeScrollBehavior(next: ScrollBehavior) { setScrollBehavior(next); save(prefix + 'scrollBehavior', next) },
    changeSidebar(next: boolean) { setCollapsed(next); save(prefix + 'sidebar', next ? 'collapsed' : 'expanded') },
    changeLocale(next: Locale) { setLocale(next); save(prefix + 'locale', next) },
    changeTheme(next: Theme) { setTheme(next); save(prefix + 'theme', next) },
  }
}
