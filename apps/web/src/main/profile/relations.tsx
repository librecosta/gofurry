import { useContext, useEffect, useRef, useState } from 'react'
import { Link } from '@tanstack/react-router'
import { PlusIcon } from '@phosphor-icons/react/dist/ssr/Plus'
import { CheckIcon } from '@phosphor-icons/react/dist/ssr/Check'
import { ArrowsLeftRightIcon } from '@phosphor-icons/react/dist/ssr/ArrowsLeftRight'
import { ScrollArea } from '../../../../workspace/src/ui/components/ScrollArea'
import { Avatar } from '../../account/avatar'
import { CurrentAccount, signIn } from '../../account/current'
import { send, useCommunity, useRead, type Page } from '../community/client'
import { publicPath } from '../community/visibility'
import { Button } from '../ui/actions'
import { ConfirmDialog, Dialog } from '../ui/dialogs'
import { EmptyState, LoadingRegion } from '../ui/feedback'
import { Tabs } from '../ui/navigation'
import { useToast } from '../ui/toast'
import { useAppend, LoadMore } from './append'
import s from './relations.module.scss'

type Direction = 'following' | 'followers'
export type Counts = { following_count?: number; follower_count?: number }
export type Relationship = Counts & { following?: boolean; follows_you?: boolean; can_follow?: boolean }
type Person = Relationship & { uid: number; name?: string; avatar?: string; bio?: string; stamp: string }
type Change = (uid: number, edge: Relationship) => void

export function FollowButton({
  uid,
  name,
  edge,
  changed,
  banner = false,
}: {
  uid: number
  name: string
  edge: Relationship
  changed: Change
  banner?: boolean
}) {
  const { locale, t, session, checking } = useCommunity()
  const me = useContext(CurrentAccount)?.entry.profile?.uid
  const toast = useToast()
  const [confirm, ask] = useState(false)
  const [busy, wait] = useState(false)
  const pending = useRef<AbortController | null>(null)
  const trigger = useRef<HTMLButtonElement>(null)
  useEffect(() => () => pending.current?.abort(), [])
  if (checking || uid === me || (session && !edge.can_follow && !edge.following)) return null
  const mutual = edge.following && edge.follows_you
  async function change() {
    if (!session) return signIn()
    if (pending.current) return
    const controller = new AbortController()
    pending.current = controller
    wait(true)
    try {
      const result = await send<Relationship>(
        locale,
        session,
        { action: edge.following ? 'unfollow' : 'follow', uid },
        controller.signal,
      )
      if (!controller.signal.aborted) changed(uid, result)
    } catch (e) {
      if (!controller.signal.aborted)
        toast({
          tone: 'danger',
          title:
            e instanceof Error && !(e instanceof TypeError)
              ? e.message
              : t('操作失败，请重试。', 'Could not update. Try again.'),
        })
    } finally {
      pending.current = null
      wait(false)
    }
  }
  return (
    <>
      <Button
        ref={trigger}
        className={s.follow}
        data-banner={banner}
        data-active={!!edge.following}
        loading={busy}
        size="compact"
        variant={edge.following ? 'secondary' : 'primary'}
        icon={mutual ? <ArrowsLeftRightIcon /> : edge.following ? <CheckIcon /> : <PlusIcon />}
        onClick={() => (edge.following ? ask(true) : void change())}
      >
        {mutual
          ? t('互相关注', 'Mutuals')
          : edge.following
            ? t('已关注', 'Following')
            : t('关注', 'Follow')}
      </Button>
      {confirm && (
        <ConfirmDialog
          title={t('取消关注「' + name + '」？', 'Unfollow ' + name + '?')}
          control={{ open: true, onOpenChange: ask }}
          finalFocus={trigger}
          closeLabel={t('关闭', 'Close')}
          cancelLabel={t('取消', 'Cancel')}
          confirmLabel={t('取消关注', 'Unfollow')}
          danger
          onConfirm={() => void change()}
        />
      )}
    </>
  )
}

type ListProps = { uid?: number; preview?: boolean; direction: Direction; changed: Change }
function People({ uid, preview, direction, changed }: ListProps) {
  const { locale, t } = useCommunity()
  const own = useContext(CurrentAccount)?.entry.profile?.uid === uid || !uid
  const payload = uid ? { action: 'relations', uid, direction } : { action: 'my_relations', direction }
  const { data, error, reload } = useRead<Page<Person>>(payload, preview)
  const [rest, set] = useState<Page<Person>>()
  const [changes, update] = useState<Record<number, Relationship>>({})
  const root = useRef<HTMLDivElement>(null)
  const { state, load } = useAppend<Page<Person>>(
    (page) => {
      set((old) => ({ more: page.more, items: [...(old?.items ?? []), ...page.items] }))
    },
    preview,
    () => {
      set(undefined)
      reload()
    },
  )
  if (error)
    return (
      <Button variant="secondary" onClick={reload}>
        {t('重试', 'Retry')}
      </Button>
    )
  if (!data) return <LoadingRegion label={t('加载中', 'Loading')} />
  const all = [...data.items, ...(rest?.items ?? [])]
  const last = all.at(-1)
  const people = [...new Map(all.map((person) => [person.uid, person])).values()].filter(
    (user) => !own || direction !== 'following' || changes[user.uid]?.following !== false,
  )
  const more = rest?.more ?? data.more
  if (!people.length && !more)
    return (
      <EmptyState
        title={
          direction === 'following'
            ? t('暂无关注', 'Not following anyone yet')
            : t('暂无关注者', 'No followers yet')
        }
      />
    )
  return (
    <ScrollArea
      ref={root}
      label={direction === 'following' ? t('正在关注', 'Following') : t('关注者', 'Followers')}
      className={s.list}
    >
      {people.map((person) => {
        const { uid, name, avatar, bio } = person
        const title =
          name === 'UID ' + uid
            ? t('用户 ', 'User ') + uid
            : (name ?? t('用户暂不可用', 'User unavailable'))
        const info = (
          <>
            <Avatar
              size={44}
              avatar={
                avatar
                  ? {
                      small: avatar,
                      medium: avatar.replace(/64\.webp$/, '256.webp'),
                      large: avatar.replace(/64\.webp$/, '512.webp'),
                    }
                  : undefined
              }
            />
            <div>
              <bdi>{title}</bdi>
              {bio && <small dir="auto">{bio}</small>}
            </div>
          </>
        )
        return (
          <div key={uid} className={s.person}>
            {name ? (
              <Link className={s.info} to={publicPath(locale, uid)}>
                {info}
              </Link>
            ) : (
              <div className={s.info}>{info}</div>
            )}
            {!preview && (
              <FollowButton
                uid={uid}
                name={title}
                edge={changes[uid] ?? person}
                changed={(id, edge) => {
                  update((old) => ({ ...old, [id]: edge }))
                  changed(id, edge)
                }}
              />
            )}
          </div>
        )
      })}
      {last && (
        <LoadMore
          root={root}
          state={state}
          more={more}
          next={() => load({ ...payload, cursor: last.uid, stamp: last.stamp })}
        />
      )}
    </ScrollArea>
  )
}

export function Relations({ uid, counts, preview }: { uid?: number; counts: Counts; preview?: boolean }) {
  const { locale, t, session } = useCommunity()
  const me = useContext(CurrentAccount)?.entry.profile?.uid
  const [direction, select] = useState<Direction>()
  const [delta, add] = useState(0)
  useEffect(() => add(0), [counts])
  const trigger = useRef<HTMLButtonElement>(null)
  const label = { following: t('正在关注', 'Following'), followers: t('关注者', 'Followers') }
  if (counts.following_count == null || counts.follower_count == null) return null
  const actions = (['following', 'followers'] as const).map((key) => (
    <button
      key={key}
      type="button"
      aria-haspopup="dialog"
      onClick={(e) => {
        trigger.current = e.currentTarget
        select(key)
      }}
    >
      <strong>
        {(key === 'following'
          ? Math.max(0, counts.following_count! + delta)
          : counts.follower_count!
        ).toLocaleString(locale)}
      </strong>
      {label[key]}
    </button>
  ))
  return (
    <>
      {uid ? actions : <div className={s.metrics}>{actions}</div>}
      {direction && (
        <Tabs.Root
          style={{ display: 'contents' }}
          value={direction}
          onValueChange={(v) => select(v as Direction)}
        >
          <Dialog
            size="medium"
            control={{
              open: true,
              onOpenChange: (v) => {
                if (!v) select(undefined)
              },
            }}
            closeLabel={t('关闭', 'Close')}
            finalFocus={trigger}
            title={
              <Tabs.List aria-label={t('关注关系', 'Connections')}>
                <Tabs.Tab value="following">{label.following}</Tabs.Tab>
                <Tabs.Tab value="followers">{label.followers}</Tabs.Tab>
              </Tabs.List>
            }
          >
            <Tabs.Panel value={direction}>
              <People
                key={[direction, session, uid].join('/')}
                {...{ uid, direction, preview }}
                changed={(_, edge) => {
                  if (!uid || uid === me) add((n) => n + (edge.following ? 1 : -1))
                }}
              />
            </Tabs.Panel>
          </Dialog>
        </Tabs.Root>
      )}
    </>
  )
}
