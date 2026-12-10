import { useEffect, useRef, useState, type ReactNode } from 'react'
import { Button } from '../main/ui/actions'
import { ErrorState, Skeleton } from '../main/ui/feedback'
import { readGamesYearbookSection, type YearbookSelection } from './games-load'
import { gamesYearbookCopy } from './games-messages'
import type { ChangeCategory, YearbookSections } from './games-data'
import styles from './games-yearbook.module.scss'

export function YearbookSectionData<K extends keyof YearbookSections>({ selection, section, category, children }: {
  selection: YearbookSelection
  section: K
  category?: ChangeCategory
  children: (data: YearbookSections[K], pages: ReactNode) => ReactNode
}) {
  const { locale, mode, year } = selection
  const m = gamesYearbookCopy[locale]
  const target = useRef<HTMLDivElement>(null)
  const [request, setRequest] = useState<{ after?: string }>()
  const [data, setData] = useState<YearbookSections[K]>()
  const [error, setError] = useState(false)
  const [loading, setLoading] = useState(false)

  useEffect(() => {
    if (!target.current) return
    const observer = new IntersectionObserver(([entry]) => {
      if (entry.isIntersecting) {
        observer.disconnect()
        setRequest({})
      }
    }, { rootMargin: '160px' })
    observer.observe(target.current.closest('section') ?? target.current)
    return () => observer.disconnect()
  }, [])

  useEffect(() => {
    if (!request) return
    const controller = new AbortController()
    setLoading(true)
    setError(false)
    void readGamesYearbookSection({ data: { section, category, after: request.after, locale, mode, year }, signal: controller.signal })
      .then(value => {
        if (controller.signal.aborted) return
        const next = value as YearbookSections[K]
        setData(previous => request.after && previous && 'items' in previous && 'items' in next
          ? { ...next, items: [...previous.items, ...next.items] } as YearbookSections[K] : next)
      })
      .catch(() => { if (!controller.signal.aborted) setError(true) })
      .finally(() => { if (!controller.signal.aborted) setLoading(false) })
    return () => controller.abort()
  }, [request, section, category, locale, mode, year])

  const next = data && 'after' in data ? data.after : undefined
  const retry = <Button onClick={() => setRequest({ ...request })}>{m.retry}</Button>
  const skeleton = <Skeleton className={styles.skeleton} />
  return <div ref={target} aria-busy={loading || (!data && !error)} aria-label={m[section]}>
    {data ? children(data, error ? <ErrorState title={m.error} action={retry} />
      : next && <Button disabled={loading} onClick={() => setRequest({ after: next })}>{loading ? m.loading : m.more}</Button>)
      : error ? <ErrorState title={m.error} action={retry} /> : skeleton}
  </div>
}
