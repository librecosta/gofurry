import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { AccountError, request, write } from '@gofurry/account/client'
import type { Locale } from '../../../i18n/preferences'
import type { GalleryState } from '../folders/folders'
import { initialFilters, useLibrary, useSelection } from '../organize/organize'

export type Link = { url: string; expires_at: string }
export type Picture = {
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
type Page = { images: Picture[]; next_cursor: string | null }
export type Use = 'thumbnail' | 'preview' | 'original' | 'download'
const endpoint = 'gallery/images'
const valid = (link?: Link) => link && Date.parse(link.expires_at) > Date.now() + 5000
const empty: Page = { images: [], next_cursor: null }

// One signed shell owns this cache. Keep only a bounded set of recent links.
export class ImageLinks {
  private cache = new Map<string, Link>()
  private pending = new Map<string, { op: AbortController; result: Promise<Link>; users: number }>()
  private remember(key: string, link: Link) {
    if (this.cache.size >= 300) this.cache.delete(this.cache.keys().next().value!)
    this.cache.set(key, link)
  }
  forget(id: string) {
    for (const use of ['preview', 'original', 'download', 'thumbnail']) {
      this.cache.delete(id + use)
      this.pending.get(id + use)?.op.abort()
      this.pending.delete(id + use)
    }
  }
  async get(image: Picture, use: Use, tag: string, signal: AbortSignal, renew = false) {
    const key = image.id + use
    const known = this.cache.get(key)
    if (!renew && known && valid(known)) return known.url
    if (!renew && use === 'thumbnail' && valid(image.thumbnail)) {
      this.remember(key, image.thumbnail)
      return image.thumbnail.url
    }
    // A visible thumbnail and Inspector can ask for the same expired link together.
    let read = this.pending.get(key)
    if (!read) {
      const op = new AbortController()
      const query = use === 'download' ? 'original&disposition=download' : use
      const result = request<Link>(endpoint + '/' + image.id + '/access?variant=' + query, {
        headers: { 'X-GoFurry-Session': tag },
        signal: op.signal,
      })
        .then(link => {
          if (!op.signal.aborted) this.remember(key, link)
          return link
        })
        .finally(() => {
          if (this.pending.get(key)?.op === op) this.pending.delete(key)
        })
      read = { op, result, users: 0 }
      this.pending.set(key, read)
    }
    const active = read
    active.users++
    const release = () => {
      if (--active.users === 0 && this.pending.get(key) === active) {
        this.pending.delete(key)
        active.op.abort()
      }
    }
    signal.addEventListener('abort', release, { once: true })
    try {
      return (await active.result).url
    } finally {
      signal.removeEventListener('abort', release)
      if (!signal.aborted) release()
    }
  }
}

export function useImages(gallery: GalleryState, links: ImageLinks, revision: number, refresh: () => void) {
  const [page, setPage] = useState(empty)
  const library = useLibrary(gallery)
  const selection = useSelection(page.images)
  const [term, setTerm] = useState('')
  const [filters, setFilters] = useState(initialFilters)
  const [sort, setSort] = useState('newest')
  const params = new URLSearchParams()
  if (term.trim()) params.set('q', term.trim())
  for (const [key, value] of Object.entries(filters)) if (value.length) params.set(key, String(value))
  const filtered = !!params.toString()
  if (sort !== 'newest') params.set('sort', sort)
  const queryKey = params.toString()
  const [selected, select] = useState<string>()
  const [activeID, activate] = useState<string>()
  const active = page.images.find(row => row.id === activeID)
  const [loading, setLoading] = useState(true)
  const [failed, setFailed] = useState(false)
  const retryCursor = useRef<string | null | undefined>(undefined)
  const [notice, setNotice] = useState<'unavailable' | 'moved'>()
  const pending = useRef<AbortController | null>(null)
  const writing = useRef<AbortController | null>(null)
  useEffect(() => () => writing.current?.abort(), [])
  const { tag, current } = gallery
  const index = page.images.findIndex(image => image.id === selected)
  async function load(cursor?: string | null, advance = false) {
    if (!tag) return
    pending.current?.abort()
    const controller = new AbortController()
    pending.current = controller
    setLoading(true)
    setFailed(false)
    try {
      const query = new URLSearchParams(queryKey)
      if (current) query.set('folder', current)
      if (cursor) query.set('cursor', cursor)
      const data = await request<Page>(endpoint + '?' + query, {
        headers: { 'X-GoFurry-Session': tag },
        signal: controller.signal,
      })
      if (controller.signal.aborted) return
      setPage(previous =>
        cursor ? { images: [...previous.images, ...data.images], next_cursor: data.next_cursor } : data,
      )
      if (!cursor) activate(id => (data.images.some(row => row.id === id) ? id : undefined))
      // An outstanding page must not reopen a closed viewer or override a step back.
      if (advance && data.images.length) select(id => (id === selected ? data.images[0].id : id))
      if (!cursor) select(id => (data.images.some(row => row.id === id) ? id : undefined))
    } catch (e) {
      if (controller.signal.aborted || gallery.sessionChanged(e)) return
      if (e instanceof AccountError && e.message === 'folder_not_found') {
        void gallery.load()
        return
      }
      retryCursor.current = cursor
      setFailed(true)
    } finally {
      if (!controller.signal.aborted) setLoading(false)
    }
  }
  // Reload the current query even if a write finished after its viewer closed.
  const [refreshID, invalidate] = useState(0)
  const previousQuery = useRef<string | undefined>(undefined)
  const previousTerm = useRef('')
  useLayoutEffect(() => {
    const delay = previousTerm.current !== term.trim() && !!term.trim()
    previousTerm.current = term.trim()
    if (previousQuery.current !== queryKey) {
      previousQuery.current = queryKey
      setPage(empty)
      setNotice(undefined)
      select(undefined)
      activate(undefined)
      selection.reset()
    }
    setLoading(true)
    setFailed(false)
    const timer = setTimeout(() => void load(), delay ? 300 : 0)
    return () => {
      clearTimeout(timer)
      pending.current?.abort()
    }
  }, [queryKey, tag, current, revision, refreshID])
  function reload() {
    invalidate(n => n + 1)
  }
  async function update(
    path: string,
    method: 'PATCH' | 'POST' | 'DELETE',
    data?: object,
    deleted: string[] = [],
  ) {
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
        if (!filtered && previousQuery.current === queryKey) return
      }
      if (deleted.length) {
        for (const id of deleted) links.forget(id)
        setPage(prev => ({ ...prev, images: prev.images.filter(row => !deleted.includes(row.id)) }))
        refresh()
      }
      reload()
    } finally {
      writing.current = null
    }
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
    reload()
    return true
  }
  function next() {
    if (index + 1 < page.images.length) select(page.images[index + 1].id)
    else if (page.next_cursor && !loading) void load(page.next_cursor, true)
  }
  // Leaving the viewer does not cancel a committed mutation. Leaving the
  // account or folder cancels its local continuation.
  async function change(image: Picture, target: string | null | undefined) {
    if (target === image.folder_id) {
      select(undefined)
      return
    }
    const remove = target === undefined
    if (remove) await update(image.id, 'DELETE', undefined, [image.id])
    else await update(image.id, 'PATCH', { folder_id: target, expected_updated_at: image.updated_at })
    select(active => (active === image.id ? undefined : active))
    if (!remove) setNotice('moved')
  }
  return {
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
    loadMore: () =>
      load(
        failed ? retryCursor.current : page.next_cursor,
        index >= 0 && index === page.images.length - 1 && !!retryCursor.current,
      ),
    notice,
    index,
    active,
    activate,
    select,
    next,
    change,
    moveImages,
    load,
    links,
    gallery,
  }
}
export type Collection = ReturnType<typeof useImages>
export type CollectionProps = { collection: Collection; locale: Locale }
