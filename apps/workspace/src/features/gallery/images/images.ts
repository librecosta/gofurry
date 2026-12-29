import { useLayoutEffect, useRef, useState, type RefObject } from 'react'
import { AccountError, write } from '@gofurry/account/client'
import type { ImageLinks } from './ImageLinks'
import { imagePage, endpoint, type Page } from './imagePage'
import type { Locale } from '../../../i18n/preferences'
import type { GalleryState } from '../folders/folders'
import { albumID, isGuide, settingsSection, galleryPath } from '../../../app/routes/paths'
import { useGalleryPreferences, type GalleryOptions } from '../../../i18n/galleryPreferences'
import type { Totals } from '../folders/order'
import { firstVisible, initialPage, requestedPage, writePage, type Destination } from './paging'
import { initialFilters, useSelection } from '../organize/organize'

export type Link = { url: string; expires_at: string }
export type Picture = {
  member?: boolean
  shared?: boolean
  position?: { earlier: boolean; later: boolean }
  animation?: import('@gofurry/browser/gallery-image').Motion | null
  taken_at?: string | null
  camera_local?: boolean
  protected: boolean
  content_id: string
  id: string
  folder_id: string | null
  original_filename: string
  mime: string
  bytes: number
  width: number
  height: number
  author_name: string | null
  source_host: string | null
  tag_ids: string[] | null
  source_url: string | null
  created_at: string
  updated_at: string
  thumbnail: Link
}
type SavedMetadata = Pick<
  Picture,
  'id' | 'author_name' | 'source_url' | 'source_host' | 'tag_ids' | 'updated_at'
>
export type BrowseMemory = {
  collection: string
  saved: number
  folder: string | null
  term: string
  filters: typeof initialFilters
  sort: string
  number: number
  size: number
  offset: number
  scroll: number
  page?: Page
  totals?: Totals
  picked: Set<string>
  selecting: boolean
  active?: string
  revision: number
}
export type BrowseContext = {
  queue?: import('../uploads/upload-queue').UploadQueue
  memory: RefObject<BrowseMemory | undefined>
  viewport: RefObject<HTMLDivElement | null>
}

export type Use = 'thumbnail' | 'preview' | 'original' | 'download'
const empty: Page = { images: [], next_cursor: null }

export function useImages(
  gallery: GalleryState,
  links: ImageLinks,
  revision: number,
  refresh: () => void,
  { memory, viewport, queue }: BrowseContext,
) {
  const prefs = useGalleryPreferences()
  const paged = prefs.browseMode === 'pagination',
    size = paged ? prefs.pageSize : 48
  const { tag, current } = gallery
  const sort = prefs.imageSort
  const protectedOnly = () => new URLSearchParams(location.search).get('protected') === 'true'
  const collectionKey =
    location.pathname + '?collect=' + (new URLSearchParams(location.search).get('collect') ?? '')
  const [resume, release] = useState(() =>
    memory.current?.collection === collectionKey &&
    memory.current.folder === current &&
    !!memory.current.filters.protected === protectedOnly()
      ? memory.current
      : undefined,
  )
  const [start] = useState(() => initialPage(paged, size, requestedPage(), resume, sort))
  const restored =
    resume?.revision === revision &&
    performance.now() - resume.saved < 60000 &&
    resume.sort === sort &&
    resume.number === start &&
    resume.size === (paged ? size : 0)
      ? resume
      : undefined
  const [number, setNumber] = useState(start)
  const [page, setPage] = useState(restored?.page ?? empty)
  const { library } = gallery
  const selection = useSelection(page.images, restored?.page ? restored : undefined)
  const [term, setTerm] = useState(resume?.term ?? '')
  const [filters, applyFilters] = useState(
    () => resume?.filters ?? { ...initialFilters, protected: protectedOnly() ? 'true' : '' },
  )
  function setFilters(next: typeof initialFilters) {
    if (next.protected !== filters.protected) {
      const url = new URL(location.href)
      if (next.protected) url.searchParams.set('protected', 'true')
      else url.searchParams.delete('protected')
      history.replaceState(history.state, '', url)
    }
    applyFilters(next)
  }
  const params = new URLSearchParams()
  if (term.trim()) params.set('q', term.trim())
  for (const [key, value] of Object.entries(filters)) if (value.length) params.set(key, String(value))
  const scope = params.toString()
  const filtered = !!scope
  if (sort !== 'newest') params.set('sort', sort)
  const album = albumID(),
    collect = new URLSearchParams(location.search).get('collect')
  if (album) params.set('album', album)
  if (collect) params.set('membership', collect)
  const queryKey = params.toString()
  const [selected, show] = useState<string>()
  const [activeID, activate] = useState<string | undefined>(restored?.active)
  const active = activeID ? page.images.find(row => row.id === activeID) : undefined
  const [loading, setLoading] = useState(!restored?.page)
  const [failed, setFailed] = useState(false)
  const [notice, setNotice] = useState<'unavailable' | 'moved'>()
  const [totals, setTotals] = useState<Totals | undefined>(
    resume?.revision === revision && performance.now() - resume.saved < 60000 ? resume.totals : undefined,
  )
  const pending = useRef<AbortController | null>(null)
  const writing = useRef<AbortController | null>(null)
  const last = useRef<Destination>({})
  const needsStats = useRef(!totals)
  const [refreshCount, invalidate] = useState(0)
  const refreshID = refreshCount + gallery.protectionRevision
  const previous = useRef({ queryKey, scope, term: term.trim(), revision, refreshID })
  const index = selected ? page.images.findIndex(image => image.id === selected) : -1
  const pageCount = Math.ceil((totals?.total_count ?? 0) / size)
  function select(id?: string) {
    if (last.current.step) {
      if (paged && pending.current) {
        pending.current.abort()
        pending.current = null
        setLoading(false)
      }
      last.current.step = undefined
      setFailed(false)
    }
    show(id)
  }
  function setSort(value: string) {
    prefs.update('imageSort', value as GalleryOptions['imageSort'])
  }
  function reload() {
    invalidate(n => n + 1)
  }
  async function load(target: Destination = {}, withStats = needsStats.current) {
    if (!tag || pending.current) return
    const op = new AbortController()
    pending.current = op
    last.current = target
    setLoading(true)
    setFailed(false)
    try {
      const result = await imagePage({
        key: queryKey,
        folder: current,
        tag,
        size,
        cursor: target.cursor,
        page: paged ? (target.page ?? number) : undefined,
        includeStats: withStats,
        signal: op.signal,
      })
      if (op.signal.aborted) return
      const { data, number: dest = 1 } = result
      if (result.totals) {
        needsStats.current = false
        setTotals(result.totals)
      }
      // Albums always use manual rank. Filtered neighbors may not be adjacent.
      // Numbered pages omit next_cursor and reuse the scope's exact total.
      if (album && !filtered && !current && !collect) {
        const total = (result.totals ?? totals)?.total_count ?? 0
        const more = paged ? dest * size < total : !!data.next_cursor
        data.images.forEach((row, i) => {
          row.position = {
            earlier: i > 0 || !!target.cursor || dest > 1,
            later: i + 1 < data.images.length || more,
          }
        })
      }
      if (target.cursor) {
        const seen = new Set(page.images.map(image => image.id))
        const added = data.images.filter(image => !seen.has(image.id))
        const next = data.next_cursor !== target.cursor && added.length ? data.next_cursor : null
        setPage({ appendedAt: page.images.length, images: [...page.images, ...added], next_cursor: next })
        if (target.step && added.length) show(added[0].id)
      } else {
        if (paged) writePage(dest, !!target.push && dest !== number)
        if (dest !== number) {
          selection.reset()
          setNumber(dest)
        }
        setPage(data)
        const chosen = target.step
          ? data.images[target.step === 1 ? 0 : data.images.length - 1]?.id
          : undefined
        activate(id => chosen ?? (data.images.some(row => row.id === id) ? id : undefined))
        show(id => chosen ?? (data.images.some(row => row.id === id) ? id : undefined))
      }
      last.current = {}
    } catch (e) {
      if (op.signal.aborted || gallery.sessionChanged(e)) return
      if (e instanceof AccountError && e.message === 'folder_not_found') {
        void gallery.load()
        return
      }
      setFailed(true)
    } finally {
      if (pending.current === op) {
        pending.current = null
        setLoading(false)
      }
    }
  }
  const scheduled = useRef<ReturnType<typeof setTimeout>>(undefined)
  const stop = () => {
    clearTimeout(scheduled.current)
    pending.current?.abort()
    pending.current = null
    last.current = {}
  }
  const restoredScroll = useRef(restored?.page ? restored.scroll : 0)
  useLayoutEffect(() => {
    const before = previous.current
    previous.current = { queryKey, scope, term: term.trim(), revision, refreshID }
    const changed = before.queryKey !== queryKey
    const delay = before.term !== term.trim() && !!term.trim()
    const uploaded = before.revision !== revision
    if (before.scope !== scope || uploaded || refreshID !== before.refreshID) needsStats.current = true
    if (before.scope !== scope) setTotals(undefined)
    if (uploaded) {
      for (const id of queue?.takeReplaced() ?? []) links.forget(id)
    }
    if (changed) {
      setPage(empty)
      setNumber(1)
      setNotice(undefined)
      show(undefined)
      activate(undefined)
      selection.reset()
    }
    const dest = changed ? 1 : number
    writePage(paged ? dest : 1, false)
    release(undefined)
    if (restored?.page && !changed && !uploaded && !refreshID) return stop
    setLoading(true)
    setFailed(false)
    scheduled.current = setTimeout(
      () => {
        void load({ page: dest })
      },
      delay ? 300 : uploaded ? 180 : 0,
    )
    return stop
  }, [queryKey, tag, current, revision, refreshID, size, paged])
  useLayoutEffect(() => {
    function back() {
      if (
        (!albumID() && location.pathname !== galleryPath) ||
        new URLSearchParams(location.search).get('folder') !== current
      )
        return
      if (protectedOnly() !== !!filters.protected) {
        applyFilters({ ...filters, protected: protectedOnly() ? 'true' : '' })
        return
      }
      if (!paged) return
      if (requestedPage() === number && !pending.current) {
        writePage(number, false)
        return
      }
      const dest = requestedPage()
      stop()
      show(undefined)
      if (dest !== number) void load({ page: dest })
      else {
        writePage(dest, false)
        setFailed(false)
        setLoading(false)
      }
    }
    window.addEventListener('popstate', back)
    return () => window.removeEventListener('popstate', back)
  })
  // Keep only this session's last view while visiting settings or the guide. Only the public
  // protected-only scope is linked. Keep search terms and signed links in memory.
  const snapshot = useRef<() => BrowseMemory>(undefined)
  useLayoutEffect(() => {
    const area = viewport.current
    snapshot.current = () => ({
      collection: collectionKey,
      saved: performance.now(),
      folder: current,
      term,
      filters,
      sort,
      revision,
      number,
      size: paged ? size : 0,
      offset: (number - 1) * size + firstVisible(area),
      scroll: area?.scrollTop ?? 0,
      page: !loading && !failed && !writing.current ? page : undefined,
      totals: writing.current || needsStats.current ? undefined : totals,
      picked: selection.picked,
      selecting: selection.active,
      active: activeID,
    })
  })
  useLayoutEffect(() => {
    memory.current = undefined
    return () => {
      if (settingsSection(location.pathname) || isGuide(location.pathname)) memory.current = snapshot.current?.()
      writing.current?.abort()
    }
  }, [])
  function jump(page: number) {
    if (!loading && page !== number && page > 0 && page <= pageCount) void load({ page, push: true })
  }
  function resize(n: number) {
    if (n === size || !paged) return
    const offset = (number - 1) * size + firstVisible(viewport.current)
    setNumber(Math.floor(offset / n) + 1)
    selection.reset()
    setPage(empty)
    prefs.update('pageSize', n as GalleryOptions['pageSize'])
  }
  function step(direction: 1 | -1) {
    const near = page.images[index + direction]
    if (near) {
      select(near.id)
      return
    }
    if (paged) {
      const dest = number + direction
      if (!loading && dest > 0 && dest <= pageCount) void load({ page: dest, push: true, step: direction })
    } else if (direction === 1 && page.next_cursor) {
      if (pending.current && last.current.cursor === page.next_cursor) last.current.step = 1
      else if (!loading) void load({ cursor: page.next_cursor, step: 1 })
    }
  }
  async function update(path: string, method: 'PATCH' | 'POST', data?: object) {
    if (!tag || writing.current) throw new AccountError(409, 'gallery_changed')
    const op = new AbortController()
    writing.current = op
    try {
      const saved = await write<SavedMetadata | undefined>(
        tag,
        endpoint + '/' + path,
        method,
        data,
        op.signal,
      )
      if (op.signal.aborted) return
      if (saved) {
        // Editable fields cannot change sort keys. Keep the viewer and loaded
        // pages unless the server needs to re-evaluate a filter.
        setPage(prev => ({
          ...prev,
          images: prev.images.map(row => (row.id === saved.id ? { ...row, ...saved } : row)),
        }))
        if (!filtered && previous.current.queryKey === queryKey) return
      }
      if (data && ('folder_id' in data || ('action' in data && data.action === 'move')))
        gallery.refreshUsage()
      reload()
    } finally {
      writing.current = null
    }
  }
  async function protect(enabled: boolean, rows: Picture[]) {
    const targets = rows.filter(image => image.protected !== enabled)
    if (!targets.length) return
    const expected = Object.fromEntries(targets.map(row => [row.id, row.updated_at]))
    const result = await gallery.protect(enabled, Object.keys(expected), [], expected)
    if (!result) return
    // Protection does not change ordering. Preserve loaded pages and viewer
    // position unless the active filter can change membership.
    if (
      filters.protected ||
      result.changed !== targets.length ||
      pending.current ||
      previous.current.queryKey !== queryKey
    ) {
      reload()
      return
    }
    setPage(prev => ({
      ...prev,
      images: prev.images.map(row =>
        expected[row.id] === row.updated_at
          ? { ...row, protected: enabled, updated_at: result.updated_at }
          : row,
      ),
    }))
  }
  async function moveImages(rows: Picture[], folder_id: string | null, batch = false) {
    if (!rows.length || rows.length > 100 || rows.every(row => row.folder_id === folder_id)) return
    if (rows.length === 1 && !batch) return change(rows[0], folder_id)
    await update('batch', 'POST', {
      action: 'move',
      folder_id,
      image_ids: rows.map(row => row.id),
      expected_updated_at: Object.fromEntries(rows.map(row => [row.id, row.updated_at])),
    })
    setNotice('moved')
  }
  function stale(error: unknown, image: Picture) {
    if (!(error instanceof AccountError) || error.message !== 'image_not_found') return false
    links.forget(image.id)
    setPage(previous => ({ ...previous, images: previous.images.filter(row => row.id !== image.id) }))
    setNotice('unavailable')
    gallery.refreshUsage()
    reload()
    return true
  }
  // Leaving the viewer does not cancel a committed mutation. Leaving the
  // account or folder cancels its local continuation.
  async function change(image: Picture, target: string | null) {
    if (target === image.folder_id) {
      select(undefined)
      return
    }
    await update(image.id, 'PATCH', { folder_id: target, expected_updated_at: image.updated_at })
    show(active => (active === image.id ? undefined : active))
    setNotice('moved')
  }
  return {
    queue,
    term,
    setTerm,
    sort,
    setSort,
    filters,
    setFilters,
    filtered,
    queryKey,
    library,
    selection,
    update,
    reload,
    page,
    loading,
    failed,
    forgetTag: (id: string) =>
      setPage(previous => ({
        ...previous,
        images: previous.images.map(row =>
          row.tag_ids?.includes(id) ? { ...row, tag_ids: row.tag_ids.filter(x => x !== id) } : row,
        ),
      })),
    stale,
    clearNotice: () => setNotice(undefined),
    paged,
    number,
    size,
    pageCount,
    totals,
    jump,
    resize,
    restoreScroll: restoredScroll.current,
    loadMore: () =>
      failed
        ? load(last.current, !last.current.cursor && needsStats.current)
        : page.next_cursor
        ? load({ cursor: page.next_cursor }, false)
        : undefined,
    notice,
    index,
    active,
    activate,
    select,
    step,
    removed(ids: string[]) {
      for (const id of ids) links.forget(id)
      if (ids.length) {
        if (selection.rows.every(row => ids.includes(row.id))) selection.reset()
        show(undefined)
        activate(undefined)
        setPage(prev => ({ ...prev, images: prev.images.filter(r => !ids.includes(r.id)) }))
      }
      gallery.refreshUsage()
      refresh()
      reload()
    },
    protect,
    moveImages,
    load: () => load(last.current, true),
    links,
    gallery,
  }
}
export type Collection = ReturnType<typeof useImages>
export type CollectionProps = { collection: Collection; locale: Locale }
