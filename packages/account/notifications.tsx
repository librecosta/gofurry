import { useState, useEffect, useSyncExternalStore } from 'react'
import { accountText } from './profile'
import { BellIcon, StarIcon, SquaresFourIcon, ShieldCheckIcon, SealCheckIcon } from '@phosphor-icons/react'
import { request, write } from './client'

type Locale = 'zh' | 'en'
export type Official = { id: 'gofurry'; zh: string; en: string }
export type Copy = { title: string; summary: string; html?: string }
export type Notice = {
  id: string
  number: number
  read: boolean
  published_at: string
  topic: 'announcement' | 'update' | 'storage' | 'ticket' | 'governance' | 'community'
  community?: string | null
  ticket?: string | null
  priority: string
  day: number | null
  resolved: boolean
  slug: string | null
  kind: string | null
  texts: Partial<Record<Locale, Copy>>
}
export type Inbox = {
  through: number
  unread: boolean
  publisher: Official
  announcements: boolean
  updates: boolean
  items: Notice[]
  more: boolean
}

export function noticeText(n: Notice, locale: Locale): Copy {
  if (n.topic !== 'storage') return n.texts[locale] ?? n.texts.en ?? n.texts.zh!
  if (n.resolved)
    return locale === 'zh'
      ? { title: '存储空间已恢复正常', summary: '本次超额已结束，无需处理。' }
      : { title: 'Storage limit restored', summary: 'This storage alert has ended.' }
  return locale === 'zh'
    ? {
        title: '存储空间超额',
        summary: (n.day ? '超额第 ' + n.day + ' 天。' : '') + '请查看数据管理，调整优先保留或释放空间。',
      }
    : {
        title: 'Storage limit exceeded',
        summary:
          (n.day ? 'Day ' + n.day + '. ' : '') +
          'Review protected files or free up storage in Data management.',
      }
}
export const inboxPath = (l: Locale) => (l === 'zh' ? '/zh' : '') + '/notifications'
export function destination(n: Notice, l: Locale) {
  if (n.topic === 'community')
    return (
      (l === 'zh' ? '/zh' : '') +
      '/my-reviews' +
      (n.community ? '?review=' + encodeURIComponent(n.community) : '')
    )
  if (n.topic === 'governance') return '/workspace/shares/'
  if (n.topic === 'ticket' && n.ticket) return (l === 'zh' ? '/zh' : '') + '/support/tickets/' + n.ticket
  if (n.topic === 'storage') return '/workspace/settings/data/'
  if (n.slug)
    return (l === 'zh' ? '/zh' : '') + (n.kind === 'article' ? '/articles/' : '/announcements/') + n.slug
  return inboxPath(l) + '/' + n.id
}

// One page-local invalidation channel. Only explicit writes refresh mounted views.
const changes = new EventTarget()
const subscribe = (f: () => void) => {
  changes.addEventListener('change', f)
  return () => changes.removeEventListener('change', f)
}
let generation = 0
export async function changeInbox(session: string, data: object) {
  await write(session, 'me/notifications', 'POST', data)
  generation++
  changes.dispatchEvent(new Event('change'))
}
const pending = new Map<string, Promise<Inbox>>()
function load(session: string, query: string, version: number) {
  const key = [session, query, version].join(':')
  const existing = pending.get(key)
  if (existing) return existing
  const call = request<Inbox>('me/notifications?' + query, {
    headers: { 'X-GoFurry-Session': session },
  }).finally(() => pending.delete(key))
  pending.set(key, call)
  return call
}
export function useInbox(session: string, query: string) {
  const version = useSyncExternalStore(
    subscribe,
    () => generation,
    () => 0,
  )
  const [retry, refresh] = useState(0)
  const [result, set] = useState<{ session: string; query: string; data?: Inbox; failed?: boolean }>()
  const [writing, setWriting] = useState(false)
  const [error, setError] = useState(false)
  useEffect(() => {
    if (!session) return
    let active = true
    setError(false)
    load(session, query, version).then(
      (data) => {
        if (active) set({ session, query, data })
      },
      () => {
        if (active) set({ session, query, failed: true })
      },
    )
    return () => {
      active = false
    }
  }, [session, query, version, retry])
  async function update(input: object) {
    setWriting(true)
    try {
      await changeInbox(session, input)
      return true
    } catch {
      setError(true)
      return false
    } finally {
      setWriting(false)
    }
  }
  const current = result?.session === session && result.query === query ? result : undefined
  return {
    data: current?.data,
    failed: current?.failed || error,
    refresh: () => refresh((r) => r + 1),
    writing,
    update,
  }
}
export function Publisher({
  publisher,
  locale,
  system = false,
}: {
  publisher: Official
  locale: Locale
  system?: boolean
}) {
  return (
    <span className="gf-publisher">
      {system ? (
        <>
          <ShieldCheckIcon size={18} />
          {locale === 'zh' ? '系统通知' : 'System'}
        </>
      ) : (
        <>
          <img src="/brand/gofurry-symbol.svg" width={20} height={20} alt="" />
          {publisher[locale]}
          <SealCheckIcon size={16} weight="fill" aria-label={locale === 'zh' ? '官方认证' : 'Verified'} />
        </>
      )}
    </span>
  )
}

export function useAccountShortcuts(locale: Locale, session?: string) {
  const { data, refresh } = useInbox(session ?? '', 'view=summary')
  const zh = locale === 'zh'
  const title = zh ? '通知' : 'Notifications'
  const unread = data?.unread
  return {
    refresh,
    items: [
      {
        label: title,
        description: unread ? (zh ? '通知，有未读消息' : 'Notifications, unread items') : undefined,
        icon: (
          <span className="gf-notice-icon" data-unread={unread || undefined}>
            <BellIcon aria-hidden size={21} />
          </span>
        ),
        href: inboxPath(locale),
      },
      { label: zh ? '收藏' : 'Favorites', icon: <StarIcon aria-hidden size={21} /> },
      {
        label: accountText[locale].workspace,
        icon: <SquaresFourIcon aria-hidden size={21} />,
        href: '/workspace/',
      },
    ],
  }
}

export function AccountShortcuts({
  items,
  className,
  external,
}: {
  items: ReturnType<typeof useAccountShortcuts>['items']
  className: string
  external?: boolean
}) {
  return (
    <div className="gf-shortcuts">
      {items.map(({ label, description, href, icon }) =>
        href ? (
          <a
            key={label}
            href={href}
            className={className}
            aria-label={description}
            target={external ? '_blank' : undefined}
            rel={external ? 'noopener noreferrer' : undefined}
          >
            {icon}
            {label}
          </a>
        ) : (
          <button type="button" key={label} disabled className={className}>
            {icon}
            {label}
          </button>
        ),
      )}
    </div>
  )
}
