import { LoadingRegion, EmptyState, ErrorState } from './ui/feedback'
import { useState, useContext, useEffect } from 'react'
import { CurrentAccount, signIn } from '../account/current'
import { useInbox, Publisher, destination, noticeText, inboxPath } from '@gofurry/account/notifications'
import { usePreferences } from '../preferences'
import { Button } from './ui/actions'
import { Checkbox } from './ui/choices'
import styles from './publications.module.scss'

export function NotificationSettings() {
  const tag = useContext(CurrentAccount)?.entry.session
  return tag ? <Preferences session={tag} key={tag} /> : null
}
function Preferences({ session }: { session: string }) {
  const { locale } = usePreferences()
  const zh = locale === 'zh'
  const { data, update, failed, writing, refresh } = useInbox(session, 'view=summary')
  return (
    <section className={styles.preferences}>
      <a href={inboxPath(locale)}>{zh ? '通知中心' : 'Notification center'} →</a>
      {failed ? (
        <Button onClick={refresh}>{zh ? '重试' : 'Retry'}</Button>
      ) : (
        data && (
          <>
            {(['announcements', 'updates'] as const).map((k) => (
              <Checkbox
                key={k}
                label={
                  k === 'announcements'
                    ? zh
                      ? '官方公告'
                      : 'Official announcements'
                    : zh
                      ? '产品更新'
                      : 'Product updates'
                }
                checked={data[k]}
                disabled={writing}
                onCheckedChange={(value) =>
                  void update({
                    action: 'preferences',
                    announcements: data.announcements,
                    updates: data.updates,
                    [k]: value,
                  })
                }
              />
            ))}
            <small>
              {zh
                ? '重新开启后仅接收新通知。存储提醒和工单回复始终开启。'
                : 'Re-enabling shows new notifications only. Storage alerts and ticket replies stay on.'}
            </small>
          </>
        )
      )}
    </section>
  )
}

export function NotificationCenter({ id }: { id?: string }) {
  const { entry } = useContext(CurrentAccount)!
  const { locale } = usePreferences()
  const zh = locale === 'zh'
  return (
    <section className={styles.page}>
      <h1>{zh ? '通知中心' : 'Notification center'}</h1>
      {entry.session ? (
        <InboxView key={entry.session + id} session={entry.session} id={id} />
      ) : entry.checking ? (
        <LoadingRegion label={zh ? '加载中' : 'Loading'} />
      ) : (
        <Button onClick={() => signIn()}>{zh ? '登录后查看' : 'Sign in to view'}</Button>
      )}
    </section>
  )
}
function InboxView({ session, id }: { session: string; id?: string }) {
  const { locale } = usePreferences()
  const zh = locale === 'zh'
  const [filter, setFilter] = useState('all')
  const [pages, setPages] = useState([0])
  const [selected, select] = useState<string[]>([])
  const query = id
    ? 'view=detail&id=' + encodeURIComponent(id)
    : 'view=list&filter=' + filter + '&before=' + pages.at(-1)
  const { data, failed, refresh, update, writing } = useInbox(session, query)
  const current = data?.items[0]
  const unread = id && current && !current.read ? current.id : undefined
  useEffect(() => {
    if (unread) void update({ action: 'read', ids: [unread] })
  }, [unread])
  const home = inboxPath(locale)
  const copy = current && noticeText(current, locale)
  const filters = zh ? ['全部', '未读', '系统通知', '官方公告'] : ['All', 'Unread', 'System', 'Official']
  async function act(action: string, ids: string[]) {
    if (await update({ action, ids })) {
      select([])
      if (id && action === 'delete') window.location.replace(home)
    }
  }
  return (
    <>
      {id ? (
        <a href={home}>← {filters[0]}</a>
      ) : (
        <>
          <div className={styles.line}>
            {['all', 'unread', 'system', 'official'].map((key, i) => (
              <Button
                key={key}
                variant={key === filter ? 'secondary' : 'ghost'}
                size="compact"
                aria-pressed={filter === key}
                onClick={() => {
                  select([])
                  setFilter(key)
                  setPages([0])
                }}
              >
                {filters[i]}
              </Button>
            ))}
            <Button
              className={styles.readAll}
              variant="ghost"
              size="compact"
              disabled={writing || !data?.unread}
              onClick={() =>
                void update({ action: 'read_all', through: data?.through }).then((ok) => {
                  if (ok) select([])
                })
              }
            >
              {zh ? '全部已读' : 'Mark all as read'}
            </Button>
          </div>
          {!!selected.length && (
            <div className={styles.line}>
              <Button
                size="compact"
                variant="secondary"
                disabled={writing}
                onClick={() => void act('read', selected)}
              >
                {zh ? '标记已读' : 'Mark as read'}
              </Button>
              <Button
                size="compact"
                variant="danger"
                disabled={writing}
                onClick={() => void act('delete', selected)}
              >
                {zh ? '删除' : 'Delete'} ({selected.length})
              </Button>
            </div>
          )}
        </>
      )}
      {failed ? (
        <ErrorState title={zh ? '通知加载失败' : 'Unable to load notifications'} action={
          <Button variant="secondary" onClick={refresh}>{zh ? '重试' : 'Retry'}</Button>
        } />
      ) : !data ? (
        <LoadingRegion label={zh ? '加载中' : 'Loading'} />
      ) : !data.items.length ? (
        <EmptyState title={zh ? '暂无可查看的通知' : 'No notifications available'} />
      ) : id && current && copy ? (
        <article
          lang={
            current.topic === 'storage' || current.texts[locale] ? locale : current.texts.en ? 'en' : 'zh'
          }
        >
          <h2>{copy.title}</h2>
          <div className={styles.line}>
            <Publisher locale={locale} publisher={data.publisher} system={current.topic === 'storage'} />
            {new Date(current.published_at).toLocaleString(locale)}
          </div>
          <p>{copy.summary}</p>
          {copy.html && <div className={styles.body} dangerouslySetInnerHTML={{ __html: copy.html }} />}
          <div className={styles.line}>
            {(current.ticket ||
              current.slug ||
              current.topic === 'storage' ||
              current.topic === 'governance' ||
              current.topic === 'community') && (
              <a href={destination(current, locale)}>{zh ? '查看详情' : 'View details'} →</a>
            )}
            <Button variant="ghost" disabled={writing} onClick={() => void act('delete', [current.id])}>
              {zh ? '删除' : 'Delete'}
            </Button>
          </div>
        </article>
      ) : (
        data.items.map((n) => {
          const text = noticeText(n, locale)
          const link = (
            <a
              href={n.ticket || n.topic === 'community' ? destination(n, locale) : home + '/' + n.id}
              onClick={(event) => {
                if (
                  (!n.ticket && n.topic !== 'community') ||
                  n.read ||
                  event.ctrlKey ||
                  event.metaKey ||
                  event.shiftKey
                )
                  return
                event.preventDefault()
                void update({ action: 'read', ids: [n.id] }).finally(() =>
                  window.location.assign(destination(n, locale)),
                )
              }}
            >
              {text.title}
            </a>
          )
          return (
            <div key={n.id} className={styles.item}>
              <Checkbox
                label=""
                aria-label={(zh ? '选择 ' : 'Select ') + text.title}
                checked={selected.includes(n.id)}
                onCheckedChange={(v) => select((old) => (v ? [...old, n.id] : old.filter((x) => x !== n.id)))}
              />
              <div>
                <div className={styles.line}>
                  <Publisher locale={locale} publisher={data.publisher} system={n.topic === 'storage'} />
                  {new Date(n.published_at).toLocaleString(locale)}
                  {n.priority !== 'normal' && (
                    <b>{n.priority === 'urgent' ? (zh ? '紧急' : 'Urgent') : zh ? '重要' : 'Important'}</b>
                  )}
                </div>
                {n.read ? link : <strong>{link}</strong>}
                <p>{text.summary}</p>
                <div className={styles.line}>
                  {!n.read && (
                    <Button
                      size="compact"
                      variant="ghost"
                      disabled={writing}
                      onClick={() => void act('read', [n.id])}
                    >
                      {zh ? '标记已读' : 'Mark as read'}
                    </Button>
                  )}
                  <Button
                    size="compact"
                    variant="ghost"
                    disabled={writing}
                    onClick={() => void act('delete', [n.id])}
                  >
                    {zh ? '删除' : 'Delete'}
                  </Button>
                </div>
              </div>
            </div>
          )
        })
      )}
      {!id && (
        <div className={styles.line}>
          {pages.length > 1 && (
            <Button
              variant="secondary"
              onClick={() => {
                setPages(pages.slice(0, -1))
                select([])
              }}
            >
              {zh ? '上一页' : 'Previous'}
            </Button>
          )}
          {data?.more && (
            <Button
              variant="secondary"
              onClick={() => {
                setPages([...pages, data.items.at(-1)!.number])
                select([])
              }}
            >
              {zh ? '下一页' : 'Next'}
            </Button>
          )}
        </div>
      )}
    </>
  )
}
