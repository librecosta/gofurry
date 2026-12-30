import { useEffect, useState, useSyncExternalStore } from 'react'
import { useLocation } from '@tanstack/react-router'
import { changeInbox, noticeText, type Notice } from '@gofurry/account/notifications'
import { ChatsIcon } from '@phosphor-icons/react/dist/ssr/Chats'
import { MegaphoneIcon } from '@phosphor-icons/react/dist/ssr/Megaphone'
import { ShieldCheckIcon } from '@phosphor-icons/react/dist/ssr/ShieldCheck'
import { HeadsetIcon } from '@phosphor-icons/react/dist/ssr/Headset'
import { PaperPlaneTiltIcon } from '@phosphor-icons/react/dist/ssr/PaperPlaneTilt'
import { ChatCircleTextIcon } from '@phosphor-icons/react/dist/ssr/ChatCircleText'
import { DotsThreeIcon } from '@phosphor-icons/react/dist/ssr/DotsThree'
import { ChecksIcon } from '@phosphor-icons/react/dist/ssr/Checks'
import { ArrowLeftIcon } from '@phosphor-icons/react/dist/ssr/ArrowLeft'
import { Button, IconButton } from '../ui/actions'
import { DropdownMenu, MenuItem } from '../ui/overlays'
import { LoadingRegion, ErrorState, EmptyState } from '../ui/feedback'
import { Login, useCommunity, useRead } from '../community/client'
import { Feed } from './feed'
import s from './messages.module.scss'

const sections = {
  mine: [ChatsIcon, '我的消息', 'My messages'],
  official: [MegaphoneIcon, '官方公告', 'Announcements'],
  system: [ShieldCheckIcon, '系统消息', 'System messages'],
  support: [HeadsetIcon, '工单助手', 'Support'],
  submission: [PaperPlaneTiltIcon, '投稿助手', 'Submissions'],
  community: [ChatCircleTextIcon, '社区助手', 'Community'],
} as const
export type Source = Exclude<keyof typeof sections, 'mine'>
type Recent = Notice & { source: Source; unread: number }
type Index = { sources: Recent[]; through: number; focus?: Source }
type Write =
  { action: 'read' | 'delete'; ids: string[] } | { action: 'read_all'; source?: Source; through: number }
export type Changes = {
  read: Set<string>
  removed: Set<string>
  through: Partial<Record<Source | 'all', number>>
}
const assistant = (k: Source) => k !== 'official' && k !== 'system'
const narrow = () => matchMedia('(max-width: 680px)')
function subscribe(fn: () => void) {
  const m = narrow()
  m.addEventListener('change', fn)
  return () => m.removeEventListener('change', fn)
}

function Count({ value }: { value?: number }) {
  const { t } = useCommunity()
  return value ? (
    <span className={s.count} aria-label={value + t(' 条未读消息', ' unread messages')}>
      {value}
    </span>
  ) : null
}
function SourceIcon({ source }: { source: Source }) {
  const Icon = sections[source][0]
  return (
    <span className={s.symbol} data-source={source}>
      <Icon size={21} weight="fill" aria-hidden />
    </span>
  )
}

export function MessageCenter({ id }: { id?: string }) {
  const { session, t, locale, mode } = useCommunity()
  const search = new URLSearchParams(useLocation().searchStr)
  const key = search.get('source')
  const source = key && key !== 'mine' && Object.hasOwn(sections, key) ? (key as Source) : undefined
  const title = t('消息中心', 'Message Center')
  return session ? (
    <Workspace
      key={[session, locale, mode, id, source].join('/')}
      session={session}
      id={id}
      initial={source}
    />
  ) : (
    <div className={s.login}>
      <h1>{title}</h1>
      <Login>{t('登录后查看', 'Sign in to view')}</Login>
    </div>
  )
}

function Workspace({ session, id, initial }: { session: string; id?: string; initial?: Source }) {
  const { zh, t, locale } = useCommunity()
  const phone = useSyncExternalStore(
    subscribe,
    () => narrow().matches,
    () => false,
  )
  const { data, previous, error, reload } = useRead<Index>({ action: 'messages', message: id })
  const directory = data ?? previous
  const [chosen, select] = useState<Source | 'mine'>()
  const [visited, remember] = useState<Source[]>([])
  const [changes, patch] = useState<Changes>({ read: new Set(), removed: new Set(), through: {} })
  const [problem, fail] = useState(false)
  const [saving, lock] = useState(false)
  const title = t('消息中心', 'Message Center')
  const [automatic, rememberFirst] = useState<Source>()
  const [lastChat, rememberChat] = useState<Source>()
  useEffect(() => {
    const sources = data?.sources.filter(x => assistant(x.source))
    if (sources && !sources.some(x => x.source === automatic))
      rememberFirst(sources.find(x => x.unread)?.source ?? sources[0]?.source)
  }, [data, automatic])
  if (error)
    return <ErrorState title={error} action={<Button onClick={reload}>{t('重试', 'Retry')}</Button>} />
  if (!directory) return <LoadingRegion label={t('加载中', 'Loading')} />
  const { sources, focus, through } = directory
  const chats = sources.filter(x => assistant(x.source))
  const latest =
    (chats.some(x => x.source === automatic) ? automatic : undefined) ??
    chats.find(x => x.unread)?.source ??
    chats[0]?.source
  const preferred = chosen ?? focus ?? initial
  const mine = !preferred || preferred === 'mine' || assistant(preferred)
  const active = preferred && preferred !== 'mine' ? preferred : !phone ? latest : undefined
  const category = mine ? 'mine' : active
  const unread = (key: Source | 'mine') =>
    key === 'mine' ? chats.reduce((n, x) => n + x.unread, 0) : sources.find(x => x.source === key)?.unread
  const name = (key: keyof typeof sections) => sections[key][zh ? 1 : 2]
  const total = sources.reduce((sum, x) => sum + x.unread, 0)
  const tabs = { mine: 'Inbox', official: 'Notices', system: 'System' }
  function open(key: Source | 'mine') {
    if (active && assistant(active)) rememberChat(active)
    if (active && !visited.includes(active)) remember([...visited, active])
    select(key)
  }
  async function write(command: Write) {
    fail(false)
    if (command.action !== 'read') lock(true)
    try {
      await changeInbox(session, command)
      patch(prev => {
        if (command.action === 'read_all') {
          const key = command.source ?? 'all'
          return {
            ...prev,
            through: { ...prev.through, [key]: Math.max(prev.through[key] ?? 0, command.through) },
          }
        }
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
    <section className={s.workspace} aria-label={title} data-mine={mine}>
      <nav className={s.nav} aria-label={title}>
        <header>
          <h1>
            <ChatsIcon aria-hidden size={21} weight="fill" />
            {title}
          </h1>
          <DropdownMenu
            trigger={
              <IconButton aria-label={t('消息中心操作', 'Message actions')}>
                <DotsThreeIcon weight="bold" />
              </IconButton>
            }
          >
            <MenuItem
              disabled={saving || !total}
              icon={<ChecksIcon />}
              onClick={() => void write({ action: 'read_all', through })}
            >
              {t('所有消息全部已读', 'Mark all messages as read')}
              {total ? ' (' + total + ')' : ''}
            </MenuItem>
          </DropdownMenu>
        </header>
        {(['mine', 'official', 'system'] as const).map(key => {
          const Icon = sections[key][0]
          return (
            <button
              key={key}
              type="button"
              aria-current={category === key ? 'page' : undefined}
              onClick={() =>
                open(
                  key === 'mine' && !phone
                    ? ((active && assistant(active) ? active : lastChat) ?? latest ?? 'mine')
                    : key,
                )
              }
            >
              <Icon aria-hidden size={19} />
              {phone && !zh ? tabs[key] : name(key)}
              <Count value={unread(key)} />
            </button>
          )
        })}
      </nav>
      <aside className={s.sources} hidden={!mine || (phone && !!active)}>
        <h2>{t('最近消息', 'Recent messages')}</h2>
        {!chats.length && phone && <EmptyState title={t('暂无消息', 'No messages')} />}
        {chats.map(x => (
          <button
            type="button"
            key={x.source}
            aria-current={x.source === active || undefined}
            onClick={() => open(x.source)}
          >
            <SourceIcon source={x.source} />
            <strong>{name(x.source)}</strong>
            <time dateTime={x.published_at}>
              {new Date(x.published_at).toLocaleDateString(locale, { month: 'short', day: 'numeric' })}
            </time>
            <span className={s.excerpt}>{noticeText(x, locale).title}</span>
            <Count value={x.unread} />
          </button>
        ))}
      </aside>
      <div className={s.reader} hidden={phone && !active}>
        {active && (
          <header>
            {phone && mine && (
              <IconButton
                onClick={() => open('mine')}
                aria-label={t('返回最近消息', 'Back to recent messages')}
              >
                <ArrowLeftIcon />
              </IconButton>
            )}
            <SourceIcon source={active} />
            <h2>{name(active)}</h2>
            <Button
              size="compact"
              variant="ghost"
              icon={<ChecksIcon />}
              disabled={saving || !unread(active)}
              aria-label={name(active) + t('全部已读', ' · Mark all as read')}
              onClick={() => void write({ action: 'read_all', through, source: active })}
            >
              {t('全部已读', 'Mark all as read')}
            </Button>
          </header>
        )}
        {problem && <small role="alert">{t('操作失败，请重试', 'Action failed. Try again.')}</small>}
        {id && !focus && !chosen && (
          <small role="status">{t('这条消息已不可用', 'Message unavailable')}</small>
        )}
        {Array.from(new Set([...visited, ...(active ? [active] : [])])).map(key => (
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
        {!active && !phone && <EmptyState title={t('暂无消息', 'No messages')} />}
      </div>
    </section>
  )
}
