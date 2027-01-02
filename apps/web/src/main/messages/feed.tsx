import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { destination, noticeText, type Notice } from '@gofurry/account/notifications'
import { DotsThreeIcon } from '@phosphor-icons/react/dist/ssr/DotsThree'
import { TrashIcon } from '@phosphor-icons/react/dist/ssr/Trash'
import { TrayIcon } from '@phosphor-icons/react/dist/ssr/Tray'
import { CaretRightIcon } from '@phosphor-icons/react/dist/ssr/CaretRight'
import { ScrollArea } from '../../../../workspace/src/ui/components/ScrollArea'
import { send, targetURL, useCommunity, type Target } from '../community/client'
import { TargetImage } from '../community/target'
import { Button, IconButton } from '../ui/actions'
import { DropdownMenu, MenuItem } from '../ui/overlays'
import { LoadingRegion, Spinner, ErrorState, EmptyState } from '../ui/feedback'
import { ConfirmDialog } from '../ui/dialogs'
import type { Changes, Source } from './center'
import s from './messages.module.scss'
import publication from '../publications.module.scss'

type Message = Notice & { title?: string; reply?: string; targets?: Target[] }
type Page = { base: string; items: Message[]; anchor?: number; older: boolean; newer: boolean }
type Direction = 'older' | 'newer'
type Props = {
  session: string
  source: Source
  active: boolean
  chat: boolean
  focus?: string
  changes: Changes
  write: (command: { action: 'read' | 'delete'; ids: string[] }) => Promise<void>
}

export function MessageEmpty({ title }: { title?: string }) {
  const { t } = useCommunity()
  return <EmptyState className={s.empty} icon={<TrayIcon size={32} aria-hidden />} title={title ?? t('暂无消息', 'No messages')} />
}

function Card({
  item,
  base,
  unread,
  remove,
}: {
  item: Message
  base: string
  unread: boolean
  remove: () => void
}) {
  const { locale, t } = useCommunity()
  const text = noticeText(item, locale)
  const label = item.ticket
    ? t('查看工单', 'View ticket')
    : item.community
      ? t('查看评价', 'View review')
      : item.slug && item.kind === 'announcement'
        ? t('阅读公告', 'Read announcement')
        : item.slug || ['storage', 'governance', 'community'].includes(item.topic)
          ? t('查看详情', 'View details')
          : null
  const subject = item.title?.trim()
  const body = (item.ticket ? item.reply : item.topic === 'community' ? '' : text.summary)?.trim()
  return (
    <article className={s.card} data-number={item.number} data-unread={unread ? item.id : undefined}>
      <div className={s.copy}>
        <h3>
          {unread && <span className={s.dot} role="img" aria-label={t('未读消息', 'Unread message')} />}
          {text.title}
        </h3>
        <DropdownMenu
          trigger={
            <IconButton className={s.more} aria-label={t('更多操作', 'More actions')}>
              <DotsThreeIcon weight="bold" />
            </IconButton>
          }
        >
          <MenuItem icon={<TrashIcon />} tone="danger" onClick={remove}>
            {t('删除消息', 'Delete message')}
          </MenuItem>
        </DropdownMenu>
        {subject && subject !== text.title && <strong>{subject}</strong>}
        {body && body !== subject && body !== text.title && <p>{body}</p>}
        {text.html && !item.slug && (
          <details>
            <summary>{t('查看正文', 'Read message')}</summary>
            <div className={publication.body} dangerouslySetInnerHTML={{ __html: text.html }} />
          </details>
        )}
        {item.targets?.map(x => (
          <a key={x.kind + x.id} href={targetURL(x, locale)} className={s.entity}>
            <TargetImage item={x} base={base} />
            <span>{x.name}</span>
          </a>
        ))}
      </div>
      {label && (
        <a className={s.action} href={destination(item, locale)}>
          {label}
          <CaretRightIcon aria-hidden size={15} />
        </a>
      )}
    </article>
  )
}

export function Feed({ session, source, active, chat, focus, changes, write }: Props) {
  const { locale, t } = useCommunity()
  const [page, set] = useState<Page>()
  const [direction, load] = useState<Direction | 'initial' | null>('initial')
  const [failed, fail] = useState<string>()
  const [deleting, ask] = useState<string>()
  const list = useRef<HTMLDivElement>(null)
  const anchor = useRef<{ number: number; offset: number } | null>(null)
  const started = useRef(false)
  const position = useRef(0)
  const mark = useRef(write)
  mark.current = write
  const through = Math.max(changes.through.all ?? 0, changes.through[source] ?? 0)
  const rows = page?.items.filter(x => !changes.removed.has(x.id)) ?? []
  if (!chat) rows.reverse()
  useEffect(() => {
    if (!active || !direction || failed) return
    const controller = new AbortController()
    const edge = direction === 'initial' ? undefined : page?.items.at(direction === 'older' ? 0 : -1)
    queueMicrotask(() => {
      if (controller.signal.aborted) return
      void send<Page>(
        locale,
        session,
        {
          action: 'messages',
          source,
          ...(edge ? { direction, cursor: edge.number, stamp: edge.published_at } : { message: focus }),
        },
        controller.signal,
      ).then(
        data => {
          if (controller.signal.aborted) return
          if (!page || !edge || direction === 'initial') set(data)
          else {
            const node = list.current!
            if (chat === (direction === 'older')) {
              const first = node.querySelector<HTMLElement>('[data-number]')
              if (first)
                anchor.current = {
                  number: Number(first.dataset.number),
                  offset: first.getBoundingClientRect().top,
                }
            }
            set({
              ...page,
              [direction]: data[direction],
              items: direction === 'older' ? [...data.items, ...page.items] : [...page.items, ...data.items],
            })
          }
          load(null)
        },
        error => {
          if (!controller.signal.aborted) fail(error.status === 403
            ? t('无权查看这些消息', 'You do not have permission to view these messages.')
            : t('消息加载失败', 'Unable to load messages'))
        },
      )
    })
    return () => controller.abort()
  }, [active, session, source, locale, focus, page, direction, failed])

  useLayoutEffect(() => {
    const node = list.current
    if (!node || !active || !page) return
    const find = (n: number) => node.querySelector<HTMLElement>('[data-number="' + n + '"]')
    if (!started.current) {
      const target = page.anchor && find(page.anchor)
      if (target)
        node.scrollTop +=
          (target.parentElement ?? target).getBoundingClientRect().top - node.getBoundingClientRect().top - 12
      else if (chat) node.scrollTop = node.scrollHeight
      started.current = true
    } else if (anchor.current) {
      const first = find(anchor.current.number)
      if (first) node.scrollTop += first.getBoundingClientRect().top - anchor.current.offset
      anchor.current = null
    } else node.scrollTop = position.current
    position.current = node.scrollTop
  }, [page, active])

  useEffect(() => {
    const node = list.current
    if (!node || !active || !page) return
    const visible = new Set<string>()
    let timer = 0
    const flush = () => {
      if (!visible.size || document.visibilityState !== 'visible') return
      // A scroll may have moved a card since the last observer delivery.
      const box = node.getBoundingClientRect()
      const ids = Array.from(node.querySelectorAll<HTMLElement>('[data-unread]')).flatMap(card => {
        const id = card.dataset.unread
        const rect = card.getBoundingClientRect()
        return id && visible.has(id) && rect.bottom > box.top && rect.top < box.bottom && rect.width
          ? [id]
          : []
      })
      if (ids.length) void mark.current({ action: 'read', ids })
      visible.clear()
    }
    const schedule = () => {
      clearTimeout(timer)
      if (visible.size) timer = window.setTimeout(flush, 280)
    }
    const observer = new IntersectionObserver(
      entries => {
        for (const entry of entries) {
          const id = entry.target.getAttribute('data-unread')
          if (!id) continue
          if (entry.isIntersecting && entry.intersectionRect.height > 0) visible.add(id)
          else visible.delete(id)
        }
        schedule()
      },
      { root: node },
    )
    node.querySelectorAll('[data-unread]').forEach(n => observer.observe(n))
    document.addEventListener('visibilitychange', schedule)
    return () => {
      clearTimeout(timer)
      observer.disconnect()
      document.removeEventListener('visibilitychange', schedule)
    }
  }, [page, active, changes])

  const top = chat ? 'older' : 'newer',
    bottom = chat ? 'newer' : 'older'
  useEffect(() => {
    const node = list.current
    if (!node || !active) return
    function onScroll() {
      if (!node) return
      position.current = node.scrollTop
      if (direction || failed || !page || node.scrollHeight <= node.clientHeight) return
      if (node.scrollTop < 64 && page[top]) load(top)
      else if (node.scrollHeight - node.scrollTop - node.clientHeight < 64 && page[bottom]) load(bottom)
    }
    node.addEventListener('scroll', onScroll, { passive: true })
    return () => node.removeEventListener('scroll', onScroll)
  }, [active, direction, page, failed, top, bottom])
  function boundary(d: Direction) {
    if (!page?.[d]) return null
    return (
      <div className={s.boundary}>
        {direction === d && !failed ? (
          <Spinner label={t('加载中', 'Loading')} />
        ) : (
          <Button size="compact" variant="ghost" disabled={!!direction} onClick={() => load(d)}>
            {d === 'older' ? t('更早消息', 'Older messages') : t('更新消息', 'Newer messages')}
          </Button>
        )}
      </div>
    )
  }
  if (page && !rows.length && !direction && !page.older && !page.newer)
    return active ? <MessageEmpty /> : null
  return (
    <div className={s.feed} hidden={!active} data-chat={chat}>
      <ScrollArea className={s.scroll} ref={list} label={t('消息列表', 'Messages')}>
        <div className={s.stream}>
          {failed ? (
            <ErrorState
              title={failed}
              action={<Button onClick={() => fail(undefined)}>{t('重试', 'Retry')}</Button>}
            />
          ) : (
            !page && <LoadingRegion label={t('加载中', 'Loading')} />
          )}
          {boundary(top)}
          {page &&
            rows.map((item, i) => {
              const date = new Date(item.published_at)
              const previous = i ? new Date(rows[i - 1].published_at) : null
              const showTime =
                !chat ||
                !previous ||
                date.toDateString() !== previous.toDateString() ||
                date.getTime() - previous.getTime() > 5 * 60 * 1000
              return (
                <div key={item.id} className={s.row}>
                  {showTime && (
                    <time dateTime={item.published_at}>
                      {date.toLocaleString(locale, {
                        year: 'numeric',
                        month: 'long',
                        day: 'numeric',
                        hour: '2-digit',
                        minute: '2-digit',
                      })}
                    </time>
                  )}
                  <Card
                    item={item}
                    base={page.base}
                    remove={() => ask(item.id)}
                    unread={!item.read && item.number > through && !changes.read.has(item.id)}
                  />
                </div>
              )
            })}
          {boundary(bottom)}
        </div>
      </ScrollArea>
      <ConfirmDialog
        danger
        control={{
          open: !!deleting,
          onOpenChange: v => {
            if (!v) ask(undefined)
          },
        }}
        title={t('删除这条消息？', 'Delete this message?')}
        confirmLabel={t('删除', 'Delete')}
        cancelLabel={t('取消', 'Cancel')}
        onConfirm={() => {
          if (deleting) void write({ action: 'delete', ids: [deleting] })
        }}
      />
    </div>
  )
}
