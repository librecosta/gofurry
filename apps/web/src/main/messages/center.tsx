import { useLayoutEffect, useReducer, useRef, useState, useSyncExternalStore } from 'react'
import { useLocation } from '@tanstack/react-router'
import { useSubscriptionRefresh, changeInbox, noticeText, type Notice } from '@gofurry/account/notifications'
import { ChatsIcon } from '@phosphor-icons/react/dist/ssr/Chats'
import { HeadsetIcon } from '@phosphor-icons/react/dist/ssr/Headset'
import { PaperPlaneTiltIcon } from '@phosphor-icons/react/dist/ssr/PaperPlaneTilt'
import { ChatCircleTextIcon } from '@phosphor-icons/react/dist/ssr/ChatCircleText'
import { DotsThreeVerticalIcon } from '@phosphor-icons/react/dist/ssr/DotsThreeVertical'
import { ChecksIcon } from '@phosphor-icons/react/dist/ssr/Checks'
import { ArrowLeftIcon } from '@phosphor-icons/react/dist/ssr/ArrowLeft'
import { BellSlashIcon } from '@phosphor-icons/react/dist/ssr/BellSlash'
import { BellIcon } from '@phosphor-icons/react/dist/ssr/Bell'
import { PushPinIcon } from '@phosphor-icons/react/dist/ssr/PushPin'
import { PushPinSlashIcon } from '@phosphor-icons/react/dist/ssr/PushPinSlash'
import { XIcon } from '@phosphor-icons/react/dist/ssr/X'
import { ScrollArea } from '../../../../workspace/src/ui/components/ScrollArea'
import { Button, IconButton } from '../ui/actions'
import { DropdownMenu, MenuItem, Tooltip } from '../ui/overlays'
import { LoadingRegion, ErrorState } from '../ui/feedback'
import { Login, useCommunity, useRead } from '../community/client'
import { Feed, MessageEmpty } from './feed'
import s from './messages.module.scss'

const sections = {
  mine: ['我的消息', 'My messages'],
  official: ['官方公告', 'Announcements'],
  system: ['系统消息', 'System messages'],
  support: ['工单助手', 'Support'],
  submission: ['投稿助手', 'Submissions'],
  community: ['社区助手', 'Community'],
} as const
const avatars = { support: HeadsetIcon, submission: PaperPlaneTiltIcon, community: ChatCircleTextIcon }
type Assistant = keyof typeof avatars
export type Source = Exclude<keyof typeof sections, 'mine'>
type Recent = Notice & { source: Source; unread: number; pinned: boolean; muted: boolean; hidden: boolean }
type Index = { sources: Recent[]; through: number; focus?: Source }
type Write =
  | { action: 'read' | 'delete'; ids: string[] }
  | { action: 'read_all'; source?: Source; through: number }
  | { action: 'pin' | 'unpin' | 'mute' | 'unmute'; source: Assistant }
  | { action: 'hide'; source: Assistant; through: number }
export type Changes = {
  read: Set<string>
  removed: Set<string>
  through: Partial<Record<Source | 'all', number>>
}

const assistant = (k: Source): k is Assistant => Object.hasOwn(avatars, k)
const narrow = () => matchMedia('(max-width: 680px)')
function subscribe(fn: () => void) {
  const m = narrow()
  m.addEventListener('change', fn)
  return () => m.removeEventListener('change', fn)
}

function Dot({ count, muted }: { count: number; muted?: boolean }) {
  const { t } = useCommunity()
  return count ? (
    <span
      className={s.dot}
      data-muted={muted || undefined}
      role="img"
      aria-label={count + t(' 条未读消息', ' unread messages')}
    />
  ) : null
}

function SourceRow({
  item,
  active,
  busy,
  open,
  hide,
}: {
  item: Recent & { source: Assistant }
  active: boolean
  busy: boolean
  open: () => void
  hide: () => void
}) {
  const { t, zh, locale } = useCommunity()
  const Avatar = avatars[item.source]
  const label = t('隐藏会话', 'Hide conversation')
  return (
    <div className={s.source} data-active={active || undefined}>
      <Tooltip
        side="right"
        trigger={
          <IconButton className={s.hide} aria-label={label} disabled={busy} onClick={hide}>
            <XIcon />
          </IconButton>
        }
      >
        {label}
      </Tooltip>
      <button className={s.choose} type="button" onClick={open} aria-current={active || undefined}>
        <span className={s.avatar} data-source={item.source}>
          <Avatar weight="fill" aria-hidden size={22} />
        </span>
        <span className={s.preview}>
          <span className={s.sourceName}>
            {sections[item.source][zh ? 0 : 1]}
            {item.pinned && <PushPinIcon size={14} weight="fill" aria-label={t('已置顶', 'Pinned')} />}
            {item.muted && <BellSlashIcon size={14} aria-label={t('免打扰', 'Muted')} />}
          </span>
          <span className={s.excerpt}>{noticeText(item, locale).title}</span>
        </span>
        <Dot count={item.unread} muted={item.muted} />
      </button>
    </div>
  )
}

function More({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <DropdownMenu
      trigger={
        <IconButton aria-label={label}>
          <DotsThreeVerticalIcon weight="bold" />
        </IconButton>
      }
    >
      {children}
    </DropdownMenu>
  )
}

export function MessageCenter({ id }: { id?: string }) {
  const { session, t, locale, mode } = useCommunity()
  const [subscription, refresh] = useReducer(version => version + 1, 0)
  useSubscriptionRefresh(refresh)
  const key = new URLSearchParams(useLocation().searchStr).get('source')
  const source = key && key !== 'mine' && Object.hasOwn(sections, key) ? (key as Source) : undefined
  return session ? (
    <Workspace
      key={[session, locale, mode, id, source, subscription].join('/')}
      session={session}
      id={id}
      initial={source}
    />
  ) : (
    <div className={s.login}>
      <h1>{t('消息中心', 'Message Center')}</h1>
      <Login>{t('登录后查看', 'Sign in to view')}</Login>
    </div>
  )
}

function Workspace({ session, id, initial }: { session: string; id?: string; initial?: Source }) {
  const { zh, t } = useCommunity()
  const phone = useSyncExternalStore(
    subscribe,
    () => narrow().matches,
    () => false,
  )
  const { data, previous, error, status, reload } = useRead<Index>({ action: 'messages', message: id })
  const directory = data ?? previous
  const [chosen, select] = useState<Source | 'mine'>()
  const [visited, remember] = useState<Source[]>([])
  const [changes, patch] = useState<Changes>({ read: new Set(), removed: new Set(), through: {} })
  const [problem, fail] = useState(false)
  const [saving, lock] = useState(false)
  const [lastChat, rememberChat] = useState<Assistant>()
  const listing = useRef<HTMLDivElement>(null)
  const offset = useRef(0)
  const chats =
    directory?.sources.filter((x): x is Recent & { source: Assistant } => assistant(x.source) && !x.hidden) ??
    []
  const latest = chats.find(x => !x.muted && x.unread) ?? chats.find(x => x.unread) ?? chats[0]
  const preferred = chosen ?? directory?.focus ?? initial
  const mine = !preferred || preferred === 'mine' || assistant(preferred)
  const selected =
    preferred &&
    preferred !== 'mine' &&
    (!assistant(preferred) ||
      chats.some(x => x.source === preferred) ||
      (!chosen && directory?.focus === preferred))
      ? preferred
      : undefined
  const active =
    selected ?? (phone ? undefined : (chats.find(x => x.source === lastChat)?.source ?? latest?.source))
  const listVisible = mine && (!phone || !active)
  // Keep the current reader stable when visible messages are marked read.
  useLayoutEffect(() => {
    if (active && assistant(active)) rememberChat(active)
    if (active) remember(prev => (prev.includes(active) ? prev : [...prev, active]))
  }, [active])
  useLayoutEffect(() => {
    if (listVisible && listing.current) listing.current.scrollTop = offset.current
  }, [listVisible])

  if (error)
    return <ErrorState title={status === 403 ? t('无权查看这些消息', 'You do not have permission to view these messages.') : error}
      action={<Button onClick={reload}>{t('重试', 'Retry')}</Button>} />
  if (!directory) return <LoadingRegion label={t('加载中', 'Loading')} />
  const { sources, focus, through } = directory
  const current = sources.find(x => x.source === active)
  const category = mine ? 'mine' : active
  const unread = (key: keyof typeof sections) =>
    key === 'mine'
      ? chats.reduce((n, x) => n + (x.muted ? 0 : x.unread), 0)
      : (sources.find(x => x.source === key)?.unread ?? 0)
  const title = t('消息中心', 'Message Center')
  const name = (key: keyof typeof sections) => sections[key][zh ? 0 : 1]
  const total = sources.reduce((n, x) => n + x.unread, 0)
  const tabs = { mine: 'Inbox', official: 'Notices', system: 'System' }
  const busy = saving || !data
  const unavailable = id && !focus && !chosen ? t('这条消息已不可用', 'Message unavailable') : undefined
  async function write(command: Write) {
    if (command.action !== 'read' && saving) return
    fail(false)
    if (command.action !== 'read') lock(true)
    try {
      await changeInbox(session, command)
      if (command.action === 'hide') {
        remember(prev => prev.filter(key => key !== command.source))
        if (active === command.source) select('mine')
      }
      patch(prev => {
        if (command.action === 'read_all' || command.action === 'hide') {
          const key = command.source ?? 'all'
          return {
            ...prev,
            through: { ...prev.through, [key]: Math.max(prev.through[key] ?? 0, command.through) },
          }
        }
        if (!('ids' in command)) return prev
        const key = command.action === 'read' ? 'read' : 'removed'
        return { ...prev, [key]: new Set([...prev[key], ...command.ids]) }
      })
      reload()
    } catch {
      fail(true)
    } finally {
      if (command.action !== 'read') lock(false)
    }
  }
  return (
    <section className={s.workspace} aria-label={title} lang={zh ? 'zh' : 'en'} data-mine={mine}>
      <nav className={s.nav} aria-label={title}>
        <header>
          <h1>
            <ChatsIcon weight="fill" aria-hidden size={19} />
            {title}
          </h1>
          <More label={t('消息中心操作', 'Message actions')}>
            <MenuItem
              disabled={busy || !total}
              icon={<ChecksIcon />}
              onClick={() => void write({ action: 'read_all', through })}
            >
              {t('所有消息全部标为已读', 'Mark all messages as read')}
            </MenuItem>
          </More>
        </header>
        {(['mine', 'official', 'system'] as const).map(key => (
          <button
            key={key}
            type="button"
            aria-current={category === key ? 'page' : undefined}
            onClick={() => select(key)}
          >
            {phone && !zh ? tabs[key] : name(key)}
            <Dot count={unread(key)} />
          </button>
        ))}
      </nav>
      <aside className={s.sources} hidden={!listVisible}>
        <h2>{t('最近消息', 'Recent messages')}</h2>
        {!chats.length && phone && listVisible ? <MessageEmpty title={unavailable} /> : (
          <ScrollArea label={t('消息来源', 'Sources')} ref={listing} className={s.scroll}>
            {phone && unavailable && <small role="status">{unavailable}</small>}
            {chats.map(x => (
              <SourceRow
                key={x.source}
                item={x}
                active={active === x.source}
                busy={busy}
                open={() => {
                  offset.current = listing.current?.scrollTop ?? 0
                  select(x.source)
                }}
                hide={() => void write({ action: 'hide', source: x.source, through })}
              />
            ))}
          </ScrollArea>
        )}
      </aside>
      <div className={s.reader} hidden={phone && !active}>
        {active ? (
          <header>
            {phone && mine && (
              <IconButton
                aria-label={t('返回最近消息', 'Back to recent messages')}
                onClick={() => select('mine')}
              >
                <ArrowLeftIcon />
              </IconButton>
            )}
            <h2>{name(active)}</h2>
            <More label={name(active) + t('操作', ' actions')}>
              {assistant(active) && current && (
                <>
                  <MenuItem
                    disabled={busy}
                    icon={current.pinned ? <PushPinSlashIcon /> : <PushPinIcon />}
                    onClick={() => void write({ action: current.pinned ? 'unpin' : 'pin', source: active })}
                  >
                    {current.pinned ? t('取消置顶', 'Unpin conversation') : t('置顶会话', 'Pin conversation')}
                  </MenuItem>
                  <MenuItem
                    disabled={busy}
                    icon={current.muted ? <BellIcon /> : <BellSlashIcon />}
                    onClick={() => void write({ action: current.muted ? 'unmute' : 'mute', source: active })}
                  >
                    {current.muted
                      ? t('关闭免打扰', 'Unmute conversation')
                      : t('开启免打扰', 'Mute conversation')}
                  </MenuItem>
                </>
              )}
              <MenuItem
                disabled={busy || !current?.unread}
                icon={<ChecksIcon />}
                onClick={() => void write({ action: 'read_all', through, source: active })}
              >
                {t('全部标为已读', 'Mark all as read')}
              </MenuItem>
              {assistant(active) && phone && current && !current.hidden && (
                <MenuItem
                  disabled={busy}
                  icon={<XIcon />}
                  onClick={() => void write({ action: 'hide', source: active, through })}
                >
                  {t('隐藏会话', 'Hide conversation')}
                </MenuItem>
              )}
            </More>
          </header>
        ) : <header><h2>{name('mine')}</h2></header>}
        {problem && <small role="alert">{t('操作失败，请重试', 'Action failed. Try again.')}</small>}
        {active && unavailable && <small role="status">{unavailable}</small>}
        {visited.map(key => (
          <Feed
            key={key}
            active={active === key}
            source={key}
            chat={assistant(key)}
            focus={focus === key ? id : undefined}
            changes={changes}
            write={write}
            session={session}
          />
        ))}
        {!active && !phone && <MessageEmpty title={unavailable ?? (chats.length ? t('请选择会话', 'Select a conversation') : undefined)} />}
      </div>
    </section>
  )
}
