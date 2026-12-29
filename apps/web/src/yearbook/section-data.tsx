import { useEffect, useRef, useState, type ReactNode } from 'react'
import { Button } from '../main/ui/actions'
import { ErrorState, Skeleton } from '../main/ui/feedback'
import { readYearbookSection, type Sections, type YearbookSelection } from './section-load'
import type { YearbookChannel } from './channel-data'
import styles from './channel-yearbook.module.scss'

const feedback = {
  zh: { retry: '重试', error: '暂时无法读取此章节', loading: '正在加载', more: '加载更多' },
  en: { retry: 'Retry', error: 'This section could not be loaded', loading: 'Loading', more: 'Load more' },
}

// Only retain first batches, and only for the lifetime of the exact SFW report.
const sections = new WeakMap<object, Map<string, unknown>>()

type PageFields = { after?: string; items?: unknown[] }

export function YearbookSectionData<C extends YearbookChannel, K extends keyof Sections[C] & string>({ selection, channel, section, title, category, active = true, children }: {
  selection: YearbookSelection
  section: K
  channel: C
  title: string
  category?: string
  active?: boolean
  children: (data: Sections[C][K], pages: ReactNode) => ReactNode
}) {
  const { locale, mode, year, snapshot } = selection
  const key = [channel, locale, year, section, category].join('/')
  const m = feedback[locale]
  const target = useRef<HTMLDivElement>(null)
  const [request, setRequest] = useState<{ after?: string }>()
  const [data, setData] = useState<Sections[C][K]>()
  const [error, setError] = useState(false)
  const [loading, setLoading] = useState(false)

  useEffect(() => {
    if (!active || request || !target.current) return
    const observer = new IntersectionObserver(([entry]) => {
      if (entry.isIntersecting) {
        observer.disconnect()
        setRequest({})
      }
    }, { rootMargin: '160px' })
    observer.observe(target.current.closest('section') ?? target.current)
    return () => observer.disconnect()
  }, [active, request])

  useEffect(() => {
    if (!request) return
    const retain = mode === 'SFW' && !request.after
    const cached = retain && sections.get(snapshot)?.get(key)
    if (cached) {
      setData(cached as Sections[C][K])
      setLoading(false)
      setError(false)
      return
    }
    const controller = new AbortController()
    setLoading(true)
    setError(false)
    void readYearbookSection({ data: { channel, section, category, after: request.after, locale, mode, year }, signal: controller.signal })
      .then(value => {
        if (controller.signal.aborted) return
        if (retain) {
          const entries = sections.get(snapshot) ?? new Map<string, unknown>()
          entries.set(key, value)
          sections.set(snapshot, entries)
        }
        const next = value as Sections[C][K]
        const incoming = value as PageFields
        setData(previous => {
          const items = (previous as PageFields | undefined)?.items
          return request.after && incoming.items && items
            ? { ...next, items: [...items, ...incoming.items] } as Sections[C][K] : next
        })
      })
      .catch(() => { if (!controller.signal.aborted) setError(true) })
      .finally(() => { if (!controller.signal.aborted) setLoading(false) })
    return () => controller.abort()
  }, [request, channel, section, category, locale, mode, year, snapshot, key])

  const next = (data as PageFields | undefined)?.after
  const retry = <Button onClick={() => setRequest({ ...request })}>{m.retry}</Button>
  const skeleton = <Skeleton className={styles.skeleton} />
  return <div ref={target} aria-busy={loading || (!data && !error)} aria-label={title}>
    {data ? children(data, error ? <ErrorState title={m.error} action={retry} />
      : next && <Button disabled={loading} onClick={() => setRequest({ after: next })}>{loading ? m.loading : m.more}</Button>)
      : error ? <ErrorState title={m.error} action={retry} /> : skeleton}
  </div>
}
