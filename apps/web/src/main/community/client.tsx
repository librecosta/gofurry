import { ReadingCache } from './reading-cache'
import { Link } from '@tanstack/react-router'
import { useContext, useEffect, useState, type ReactNode } from 'react'
import { checkSessionFailure } from '../../account/client'
import type { ProductTier } from '../../account/profile'
import { CurrentAccount, signIn } from '../../account/current'
import { usePreferences } from '../../preferences'
import { publicPath } from './visibility'
import { entityPath } from '../../catalog/public-path'
import { Button } from '../ui/actions'
import { LoadingRegion } from '../ui/feedback'
import styles from './community.module.scss'
export { styles as s }
export type Kind = 'game' | 'site'
export type Target = { kind: Kind; id: string; slug: string; name: string; image?: string; domain?: string }
export type Author = { uid: number; name: string; avatar?: string; profile: boolean; tier: ProductTier | null }
export type Settings = { show_following:boolean; show_followers:boolean; show_contribution_history:boolean; show_membership:boolean; profile: boolean; history: boolean; credit: boolean; likes: boolean; limit?: string }
export type Page<T> = { items: T[]; more: boolean }
export type Detail = { kind: Kind; target: string }
export const targetURL = (t: Target, lang: 'zh' | 'en') =>
  entityPath(t.kind === 'site' ? 'sites' : 'games', t.id, t.slug, lang)
export function useCommunity() {
  const { locale, contentPreference } = usePreferences()
  const account = useContext(CurrentAccount)
  const session = account?.entry.session
  const zh = locale === 'zh'
  return {
    locale,
    zh,
    root: zh ? '/zh' : '',
    t: (cn: string, en: string) => (zh ? cn : en),
    session,
    main: account?.entry.profile?.services?.main ?? 'active',
    mode: contentPreference,
    checking: account?.entry.checking,
  }
}
export function Login({ children }: { children?: ReactNode }) {
  const { t, checking } = useCommunity()
  return checking ? <LoadingRegion label={t('加载中', 'Loading')} /> : (
    <div className={styles.line}>
      <Button onClick={() => signIn()}>{children ?? t('登录后继续', 'Sign in to continue')}</Button>
    </div>
  )
}
class CommunityError extends Error {
  constructor(readonly status: number, message: string) {
    super(message)
  }
}
export async function send<T>(
  locale: string,
  session: string | undefined,
  data: object,
  signal?: AbortSignal,
): Promise<T> {
  const res = await fetch('/community-data', {
    method: 'POST',
    cache: 'no-store',
    redirect: 'error',
    signal,
    headers: { 'Content-Type': 'application/json', ...(session ? { 'X-GoFurry-Session': session } : {}) },
    body: JSON.stringify({ ...data, locale }),
  })
  if (!res.ok) {
    const key = (await res.json().catch(() => null))?.error?.message
    if (!signal?.aborted) checkSessionFailure(session, res.status, key)
    const msg: Record<string, string[]> = {
      following_limit: ['已达到关注上限（5000 人）', 'You can follow up to 5,000 people.'],
      support_active: [
        '最多同时处理 5 份投稿，请先完成或撤回一份。',
        'Finish or withdraw one of your five active submissions first.',
      ],
      support_limited: [
        '社区互动受限，请查看消息或联系支持。',
        'Community access limited. Check messages or contact support.',
      ],
      support_daily: ['已达今日上限', 'Daily limit reached'],
    }
    const status: Record<number, string[]> = {
      400: ['请检查内容、目标及格式。', 'Check the content, target and format.'],
      401: ['请重新登录', 'Sign in again.'],
      404: ['内容不可用或已设为私密。', 'Unavailable or private.'],
      409: ['内容已变更，请刷新后再试。', 'Content changed. Refresh and try again.'],
      429: ['操作频繁，请稍后再试。', 'Please try again later.'],
    }
    throw new CommunityError(
      res.status,
      (msg[key] ?? status[res.status] ?? ['请求失败，请稍后重试。', 'Request failed. Try again.'])[
        locale === 'zh' ? 0 : 1
      ],
    )
  }
  return res.json()
}
// Only explicitly opted-in public surfaces keep a short-lived snapshot.
// Reusing a page or recording a later batch never extends its original lifetime.
export function useRead<T>(
  request: object | null,
  publicOnly = false,
  refreshKey = 0,
  minutes = 0,
  seed?: T,
) {
  const { locale, session, mode, main, checking } = useCommunity()
  const memory = useContext(ReadingCache)
  const tag = publicOnly ? undefined : session
  const [version, refresh] = useState(0)
  const payload = JSON.stringify(request)
  const subject =
    request && 'target' in request ? request.target : request && 'uid' in request ? request.uid : null
  const scope = JSON.stringify([
    mode,
    tag,
    locale,
    publicOnly,
    minutes && !publicOnly ? main : null,
    minutes ? subject : null,
  ])
  const cacheKey = JSON.stringify([payload, scope, refreshKey])
  const key = JSON.stringify([cacheKey, version])
  type Result = { key: string; scope: string; data?: T; status?: number; error?: string; expires: number }
  const [result, set] = useState<Result | undefined>(() =>
    seed && !session ? { key, scope, data: seed, expires: Date.now() + minutes * 60000 } : undefined,
  )
  const enabled = !!request && (publicOnly || !checking)
  const match = result?.key === key ? result : undefined
  const cached = minutes && enabled && !match ? memory?.get(cacheKey) : undefined
  const current =
    match ??
    (cached ? ({ key, scope, data: cached.value as T, expires: cached.expires } as Result) : undefined)
  const [renewal, renew] = useState(0)
  function revalidate() {
    if (current?.data && current.expires <= Date.now()) renew(x => x + 1)
  }
  useEffect(() => {
    if (!enabled) return
    const hit = minutes ? memory?.get(cacheKey) : undefined
    if (hit) {
      set({ key, scope, data: hit.value as T, expires: hit.expires })
      return
    }
    if (minutes && match?.data && match.expires > Date.now()) {
      memory?.put(cacheKey, match.data, match.expires, !!tag)
      return
    }
    const controller = new AbortController()
    queueMicrotask(() => {
      if (controller.signal.aborted) return
      void send<T>(locale, tag, JSON.parse(payload), controller.signal).then(
        data => {
          if (controller.signal.aborted) return
          const expires = Date.now() + minutes * 60000
          if (minutes) memory?.put(cacheKey, data, expires, !!tag)
          set({ key, scope, data, expires })
        },
        e => {
          if (!controller.signal.aborted) set({ key, scope, status: e.status, error: e.message, expires: 0 })
        },
      )
    })
    return () => controller.abort()
  }, [enabled, key, locale, tag, payload, scope, cacheKey, minutes, renewal])
  return {
    ...(enabled || (seed && !session && !version) ? current : undefined),
    previous: enabled && result?.scope === scope && result.key !== key ? result.data : undefined,
    revalidate,
    remember: (data: T) => {
      if (!current) return
      if (memory?.get(cacheKey)?.expires === current.expires)
        memory.put(cacheKey, data, current.expires, !!tag)
      set(previous =>
        previous?.key === key && previous.expires === current.expires ? { ...previous, data } : previous,
      )
    },
    reload: () => {
      if (minutes) memory?.remove(cacheKey)
      refresh(v => v + 1)
    },
  }
}
export function useWrite() {
  const { locale, session } = useCommunity()
  const [busy, set] = useState(false)
  const [error, fail] = useState<Error>()
  async function run<T = unknown>(payload: object, done: (value: T) => void) {
    if (!session || busy) return
    set(true)
    fail(undefined)
    try {
      done(await send<T>(locale, session, payload))
    } catch (e) {
      fail(e as Error)
    } finally {
      set(false)
    }
  }
  return {
    busy,
    run,
    clearError: () => fail(undefined),
    conflict: error instanceof CommunityError && error.status === 409,
    error: error ? (
      <p role="alert" className={styles.error}>
        {error.message}
      </p>
    ) : null,
  }
}
export function AuthorLabel({ user, onVisit, children, className }: { user: Author; onVisit?: () => void; children?: ReactNode; className?: string }) {
  const { locale } = useCommunity()
  const label = (
    <span className={styles.identity}>
      {user.avatar ? <img alt="" loading="lazy" decoding="async" src={user.avatar} /> : <span aria-hidden>{Array.from(user.name)[0]}</span>}
      {user.name}
    </span>
  )
  return user.profile ? (
    <Link className={className} to={publicPath(locale, user.uid)} onClick={onVisit}>{label}{children}</Link>
  ) : children ? <div className={className}>{label}{children}</div> : label
}
export const kinds = {
  site: ['推荐网站', 'Submit a site'],
  game: ['推荐游戏', 'Submit a game'],
  site_fix: ['网站资料纠错', 'Site correction'],
  game_fix: ['游戏资料纠错', 'Game correction'],
}
export function choices(items: Record<string, string[]>, zh: boolean) {
  return Object.entries(items).map(([value, n]) => ({ value, label: n[zh ? 0 : 1]! }))
}
