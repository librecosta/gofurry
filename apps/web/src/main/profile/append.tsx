import { useEffect, useEffectEvent, useRef, useState, type RefObject } from 'react'
import { send, useCommunity } from '../community/client'
import { Button } from '../ui/actions'
import { LoadingRegion } from '../ui/feedback'
import s from './relations.module.scss'

// Each list is mounted under a key containing the viewer, subject and query.
export function useAppend<T>(receive: (page: T) => void, preview = false, unavailable?: () => void) {
  const { locale, session } = useCommunity()
  const pending = useRef<AbortController | null>(null)
  const [state, set] = useState<'idle' | 'busy' | 'failed'>('idle')
  useEffect(
    () => () => {
      pending.current?.abort()
      pending.current = null
    },
    [],
  )
  function load(payload: object) {
    if (pending.current) return
    const request = new AbortController()
    pending.current = request
    set('busy')
    void send<T>(locale, preview ? undefined : session, payload, request.signal)
      .then(page => {
        if (request.signal.aborted) return
        receive(page)
        set('idle')
      })
      .catch(error => {
        if (request.signal.aborted) return
        if (error.status === 404 && unavailable) {
          set('idle')
          unavailable()
        } else set('failed')
      })
      .finally(() => {
        if (pending.current === request) pending.current = null
      })
  }
  return { state, load }
}

export function LoadMore({
  root,
  next,
  state,
  more,
  limited,
  automatic,
}: {
  root?: RefObject<HTMLDivElement | null>
  next: () => void
  state: 'idle' | 'busy' | 'failed'
  more: boolean
  limited?: boolean
  automatic?: boolean
}) {
  const { t } = useCommunity()
  const sentinel = useRef<HTMLDivElement>(null)
  const load = useEffectEvent(next)
  const autoOnly = automatic && (typeof window === 'undefined' || window.IntersectionObserver)
  useEffect(() => {
    if (
      (root && !root.current) ||
      !sentinel.current ||
      state !== 'idle' ||
      !more ||
      !window.IntersectionObserver
    )
      return
    const observer = new IntersectionObserver(
      entries => {
        if (entries.some(e => e.isIntersecting) && sentinel.current) load()
      },
      { root: root?.current ?? null, rootMargin: '400px 0px' },
    )
    observer.observe(sentinel.current)
    return () => observer.disconnect()
  }, [root, state, more])
  return (
    <div className={s.more} ref={sentinel} aria-live="polite">
      {!more ? (
        <span className={s.end}>
          {limited
            ? t('仅展示最近 100 位用户', 'Only the 100 most recent users are shown')
            : t('暂无更多内容', 'No more content')}
        </span>
      ) : state === 'busy' ? (
        <LoadingRegion label={t('加载中', 'Loading')} />
      ) : autoOnly && state === 'idle' ? null : (
        <>
          {state === 'failed' && <span>{t('加载失败', 'Could not load more')}</span>}
          <Button variant="ghost" size="compact" onClick={next}>
            {state === 'failed' ? t('重试', 'Retry') : t('加载更多', 'Load more')}
          </Button>
        </>
      )}
    </div>
  )
}
