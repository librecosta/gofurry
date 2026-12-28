import { useState, useEffect, useRef, useSyncExternalStore } from 'react'
import { Popover } from '@base-ui/react/popover'
import { BellIcon, ShieldCheckIcon, SealCheckIcon } from '@phosphor-icons/react'
import { request, write } from './client'

type Locale = 'zh' | 'en'
export type Official = { id: 'gofurry'; zh: string; en: string }
export type Copy = { title: string; summary: string; html?: string }
export type Notice = {
  id: string
  number: number
  read: boolean
  published_at: string
  topic: 'announcement' | 'update' | 'storage'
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
    let active = true
    setError(false)
    load(session, query, version).then(
      data => {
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
    refresh: () => refresh(r => r + 1),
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

export function NotificationBell({
  session,
  locale,
  external = false,
  className,
  workspace = false,
}: {
  session: string
  locale: Locale
  external?: boolean
  className?: string
  workspace?: boolean
}) {
  const zh = locale === 'zh'
  const [open, setOpen] = useState(false)
  const [opened, visit] = useState(false)
  const { data, update, failed, refresh, writing } = useInbox(
    session,
    opened ? 'view=recent' : 'view=summary',
  )
  const last = useRef(false)
  useEffect(() => {
    if (data) last.current = data.unread
  }, [data])
  const unread = data?.unread ?? last.current
  const title = zh ? '通知' : 'Notifications'
  const label = unread ? (zh ? '通知，有未读消息' : 'Notifications, unread items') : title
  const target = external ? '_blank' : undefined
  return (
    <Popover.Root
      open={open}
      onOpenChange={v => {
        if (v) {
          if (opened) refresh()
          else visit(true)
        }
        setOpen(v)
      }}
    >
      <Popover.Trigger className={'gf-bell ' + (className ?? '')} title={label} aria-label={label}>
        <BellIcon size={20} aria-hidden />
        {unread && <i />}
      </Popover.Trigger>
      <Popover.Portal data-workspace-design={workspace ? '' : undefined}>
        <Popover.Positioner className="gf-inbox-layer" align="end" sideOffset={8} collisionPadding={10}>
          <Popover.Popup
            data-surface={workspace ? 'elevated' : undefined}
            className="gf-inbox"
            aria-label={title}
          >
            <header>
              <Popover.Title>{title}</Popover.Title>
              <button
                type="button"
                disabled={!data?.unread || writing}
                onClick={() => data && void update({ action: 'read_all', through: data.through })}
              >
                {zh ? '全部已读' : 'Mark all as read'}
              </button>
            </header>
            {failed ? (
              <button type="button" onClick={refresh}>
                {zh ? '加载失败，重试' : 'Unable to load. Retry'}
              </button>
            ) : !data ? (
              <p role="status">…</p>
            ) : !data.items.length ? (
              <p>{zh ? '暂无通知' : 'No notifications'}</p>
            ) : (
              data.items.map(n => {
                const copy = noticeText(n, locale)
                const href = destination(n, locale)
                return (
                  <a
                    key={n.id}
                    href={href}
                    target={target}
                    rel="noopener noreferrer"
                    data-unread={!n.read || undefined}
                    onClick={async event => {
                      if (n.read) return
                      const navigate = !external && !event.ctrlKey && !event.metaKey
                      if (navigate) event.preventDefault()
                      const success = await update({ action: 'read', ids: [n.id] })
                      if (success && navigate) window.location.assign(href)
                    }}
                  >
                    <small>
                      <Publisher publisher={data.publisher} locale={locale} system={n.topic === 'storage'} />
                      <time>{new Date(n.published_at).toLocaleDateString(locale)}</time>
                    </small>
                    <strong>
                      {n.priority !== 'normal' && (
                        <em>
                          {n.priority === 'urgent' ? (zh ? '紧急' : 'Urgent') : zh ? '重要' : 'Important'}{' '}
                          ·{' '}
                        </em>
                      )}
                      {copy.title}
                    </strong>
                    <span>{copy.summary}</span>
                  </a>
                )
              })
            )}
            <footer>
              <a href={inboxPath(locale)} target={target} rel="noopener noreferrer">
                {zh ? '查看全部通知' : 'View all notifications'}
              </a>
            </footer>
          </Popover.Popup>
        </Popover.Positioner>
      </Popover.Portal>
    </Popover.Root>
  )
}
