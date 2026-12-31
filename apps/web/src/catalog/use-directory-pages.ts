import { withRequestSignal } from '../request-signal'
import { useCallback, useEffect, useEffectEvent, useLayoutEffect, useRef, useState, type MouseEvent } from 'react'
import { useRouterState } from '@tanstack/react-router'

type PageError = 'stale' | 'unavailable'
type DirectoryPosition = { scope: string; depth: number; y: number }
type Batch<Item> = { items: Item[]; next?: string }
type DirectoryPages<Item> = { scope: string; source: Batch<Item>; rows: Item[]; next?: string; depth: number; restoreY?: number }

// Never mix batches from different route snapshots, even for identical URLs.
const batches = new WeakMap<object, { historyKey: string; page: DirectoryPages<unknown> }>()
const refreshed = new WeakMap<object, object>()
const directoryPositions = new Map<string, DirectoryPosition>()

export function useDirectoryRefresh<T extends object>(source: T, load: (signal: AbortSignal) => Promise<T>) {
  const [snapshot, setSnapshot] = useState<{ source: T; data: T }>()
  const [refreshing, setRefreshing] = useState(false)
  const request = useRef<AbortController>(undefined)
  useEffect(() => () => request.current?.abort(), [source])

  async function refresh() {
    if (request.current && !request.current.signal.aborted) return
    const controller = new AbortController()
    request.current = controller
    setRefreshing(true)
    try {
      const data = await withRequestSignal([controller.signal], 5000, load)
      if (controller.signal.aborted) return
      refreshed.set(source, data)
      setSnapshot({ source, data })
      return 'loaded'
    } catch {
      if (!controller.signal.aborted) return 'failed'
    } finally {
      if (request.current === controller) {
        request.current = undefined
        setRefreshing(false)
      }
    }
  }

  return { data: snapshot?.source === source ? snapshot.data : (refreshed.get(source) as T | undefined) ?? source, refreshing, refresh }
}

export function useDirectoryPages<Item extends { public_id: string }>({ data, scope, canAppend, detailLink, load }: {
  data: Batch<Item>; scope: string; canAppend: boolean; detailLink: string
  load: (cursor: string, signal: AbortSignal) => Promise<Batch<Item> | 'stale'>
}) {
  const location = useRouterState({ select: state => state.location })
  const historyKey = location.state.__TSR_key
  const [extra, setExtra] = useState<DirectoryPages<Item>>()
  const [loading, setLoading] = useState(false)
  const [showSkeleton, setShowSkeleton] = useState(false)
  const [issue, setIssue] = useState<PageError>()
  const pending = useRef<AbortController>(undefined)
  const restore = useRef<DirectoryPosition>(undefined)
  const sentinel = useRef<HTMLDivElement>(null)
  const active = useRef({ data, href: location.href })
  active.current = { data, href: location.href }

  const accumulated = extra?.scope === scope && extra.source === data ? extra : undefined
  const results = accumulated?.rows ?? data.items
  const next = accumulated ? accumulated.next : data.next
  const depth = accumulated?.depth ?? 1

  const cancel = useCallback(() => {
    pending.current?.abort()
    pending.current = undefined
    restore.current = undefined
    setLoading(false)
    setShowSkeleton(false)
  }, [])

  const append = useCallback(async (cursor: string, rows: Item[], depth: number) => {
    if (pending.current || active.current.data !== data || active.current.href !== location.href) return
    const position = restore.current
    const controller = new AbortController()
    pending.current = controller
    const current = () => pending.current === controller && active.current.data === data && active.current.href === location.href
    setLoading(true)
    setIssue(undefined)
    const skeletonDelay = setTimeout(() => { if (current()) setShowSkeleton(true) }, 140)
    try {
      const seen = new Set(rows.map(item => item.public_id))
      const targetDepth = position?.depth ?? depth + 1
      let next: string | undefined = cursor
      while (next && depth < targetDepth) {
        const pageCursor: string = next
        const batch = await withRequestSignal([controller.signal], 5000, signal => load(pageCursor, signal))
        if (!current()) return
        if (batch === 'stale') { setIssue('stale'); return }
        const additions = batch.items.filter(item => {
          if (seen.has(item.public_id)) return false
          seen.add(item.public_id)
          return true
        })
        rows = [...rows, ...additions]
        next = batch.next === next ? undefined : batch.next
        depth += 1
        setExtra({ scope, source: data, rows, next, depth, restoreY: !next || depth === targetDepth ? position?.y : undefined })
      }
      restore.current = undefined
    } catch {
      if (current()) setIssue('unavailable')
    } finally {
      clearTimeout(skeletonDelay)
      if (current()) {
        pending.current = undefined
        setLoading(false)
        setShowSkeleton(false)
      }
    }
  }, [data, load, location.href, scope])

  useEffect(() => {
    cancel()
    setIssue(undefined)
    setExtra(undefined)
    return () => {
      pending.current?.abort()
      pending.current = undefined
      restore.current = undefined
    }
  }, [cancel, data, location.href])

  useEffect(() => {
    if (!historyKey || !canAppend || !data.next) return
    const position = directoryPositions.get(historyKey)
    if (!position || position.scope !== scope) return
    directoryPositions.delete(historyKey)
    const saved = batches.get(data.items)
    if (saved?.historyKey === historyKey && saved.page.scope === scope && saved.page.depth === position.depth) {
      setExtra({ ...saved.page as DirectoryPages<Item>, source: data, restoreY: position.y })
      return
    }
    restore.current = position
    void append(data.next, data.items, 1)
  }, [append, canAppend, data, historyKey, scope])

  useLayoutEffect(() => {
    if (accumulated?.restoreY !== undefined) window.scrollTo({ top: accumulated.restoreY, behavior: 'instant' })
  }, [accumulated])

  const loadMore = useCallback(() => {
    if (next && canAppend) void append(next, results, depth)
  }, [append, canAppend, depth, next, results])

  useEffect(() => {
    if (!sentinel.current || loading || issue || !canAppend) return
    const observer = new IntersectionObserver(entries => {
      if (entries.some(entry => entry.isIntersecting)) loadMore()
    }, { rootMargin: '0px 0px 300px' })
    observer.observe(sentinel.current)
    return () => observer.disconnect()
  }, [canAppend, issue, loadMore, loading, next])

  function rememberPosition(event: MouseEvent<HTMLElement>) {
    if (!historyKey || !accumulated || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return
    const link = event.target instanceof Element ? event.target.closest(detailLink) : null
    if (!(link instanceof HTMLAnchorElement) || link.target || link.origin !== window.location.origin) return
    if (scope.startsWith('SFW:') && accumulated.depth <= 4) batches.set(data.items, { historyKey, page: accumulated })
    directoryPositions.set(historyKey, { scope, depth: accumulated.depth, y: window.scrollY })
    if (directoryPositions.size > 16) directoryPositions.delete(directoryPositions.keys().next().value!)
  }

  return { results, next, loading, showSkeleton, issue, sentinel, loadMore, cancel, rememberPosition }
}

// A history traversal can cancel navigation before the loader changes the applied key.
export function useDirectoryHistory(reset: () => void) {
  const restore = useEffectEvent(reset)
  useEffect(() => {
    const onPop = () => restore()
    window.addEventListener('popstate', onPop)
    return () => window.removeEventListener('popstate', onPop)
  }, [])
}
