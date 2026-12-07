import { useCallback, useEffect, useLayoutEffect, useRef, useState, type MouseEvent } from 'react'
import { useRouterState } from '@tanstack/react-router'
import { apiQuery, decodeDirectory, directoryPageSize, directorySort, type Criteria, type Directory } from './data'
import type { Page } from './load'

type PageError = 'stale' | 'unavailable'
type DirectoryPosition = { scope: string; depth: number; y: number }
type DirectoryPages = { scope: string; source: Directory; rows: Directory['items']; next?: string; depth: number; restoreY?: number }

// Depth and position belong to a history entry. Reload cards and cursors from the active public snapshot.
const directoryPositions = new Map<string, DirectoryPosition>()

export function useDirectoryPages({ page, data, criteria, scope, canAppend }: {
  page: Page; data: Directory; criteria: Criteria; scope: string; canAppend: boolean
}) {
  const { locale, region } = page
  const location = useRouterState({ select: state => state.location })
  const historyKey = location.state.__TSR_key
  const [extra, setExtra] = useState<DirectoryPages>()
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

  const append = useCallback(async (cursor: string, rows: Directory['items'], depth: number) => {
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
        const response = await fetch('/api/v1/sites/directory?' + apiQuery({ ...criteria, sort: directorySort(criteria) }, locale, next, directoryPageSize), {
          signal: AbortSignal.any([controller.signal, AbortSignal.timeout(5000)]), redirect: 'error', credentials: 'omit',
        })
        if (!current()) return
        if (response.status === 400) { setIssue('stale'); return }
        if (!response.ok || response.headers.get('x-gofurry-region') !== region || response.headers.get('x-gofurry-content-mode') !== 'SFW') throw new Error()
        const batch = decodeDirectory(await response.json(), directoryPageSize)
        if (!current()) return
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
  }, [criteria, data, locale, location.href, region, scope])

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
    const link = event.target instanceof Element ? event.target.closest('article[data-site-id] a') : null
    if (!(link instanceof HTMLAnchorElement) || link.target || link.origin !== window.location.origin) return
    directoryPositions.set(historyKey, { scope, depth: accumulated.depth, y: window.scrollY })
    if (directoryPositions.size > 16) directoryPositions.delete(directoryPositions.keys().next().value!)
  }

  return { results, next, loading, showSkeleton, issue, sentinel, loadMore, cancel, rememberPosition }
}
