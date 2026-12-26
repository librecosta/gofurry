import { useEffect, useRef, useState } from 'react'
import { AccountError, request, write } from '@gofurry/account/client'
import type { GalleryState } from './folders'

export type Link = { url: string; expires_at: string }
export type Picture = {
  id: string
  folder_id: string | null
  original_filename: string
  mime: string
  bytes: number
  width: number
  height: number
  source_url: string | null
  created_at: string
  updated_at: string
  thumbnail: Link
}
type Page = { images: Picture[]; next_cursor: string | null }
export type Use = 'thumbnail' | 'preview' | 'original' | 'download'
const endpoint = 'gallery/images'
const valid = (link?: Link) => link && Date.parse(link.expires_at) > Date.now() + 5000
const empty: Page = { images: [], next_cursor: null }

// One signed shell owns this cache. Keep only a bounded set of recent links.
export class ImageLinks {
  private cache = new Map<string, Link>()
  private remember(key: string, link: Link) {
    if (this.cache.size >= 300) this.cache.delete(this.cache.keys().next().value!)
    this.cache.set(key, link)
  }
  forget(id: string) {
    for (const use of ['preview', 'original', 'download', 'thumbnail']) this.cache.delete(id + use)
  }
  async get(image: Picture, use: Use, tag: string, signal: AbortSignal, renew = false) {
    const key = image.id + use
    const known = this.cache.get(key)
    if (!renew && known && valid(known)) return known.url
    if (!renew && use === 'thumbnail' && valid(image.thumbnail)) {
      this.remember(key, image.thumbnail)
      return image.thumbnail.url
    }
    const query = use === 'download' ? 'original&disposition=download' : use
    const link = await request<Link>(endpoint + '/' + image.id + '/access?variant=' + query, {
      headers: { 'X-GoFurry-Session': tag },
      signal,
    })
    if (!signal.aborted) this.remember(key, link)
    return link.url
  }
}

export function useImages(gallery: GalleryState, links: ImageLinks, revision: number, refresh: () => void) {
  const [page, setPage] = useState(empty)
  const [selected, select] = useState<string>()
  const [loading, setLoading] = useState(true)
  const [failed, setFailed] = useState(false)
  const [notice, setNotice] = useState<'deleted' | 'moved'>()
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
      const query = new URLSearchParams()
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
      if (advance && data.images.length) select(data.images[0].id)
    } catch (e) {
      if (controller.signal.aborted || gallery.sessionChanged(e)) return
      if (e instanceof AccountError && e.message === 'folder_not_found') {
        void gallery.load()
        return
      }
      setFailed(true)
    } finally {
      if (!controller.signal.aborted) setLoading(false)
    }
  }
  useEffect(() => {
    void load()
    return () => pending.current?.abort()
  }, [revision, tag, current])
  function next() {
    if (index + 1 < page.images.length) select(page.images[index + 1].id)
    else if (page.next_cursor && !loading) void load(page.next_cursor, true)
  }
  // Leaving the viewer does not cancel a committed mutation. Leaving the
  // account or folder cancels its local continuation.
  async function change(image: Picture, target: string | null | undefined) {
    if (!tag || writing.current) return
    if (target === image.folder_id) {
      select(undefined)
      return
    }
    const remove = target === undefined
    const controller = new AbortController()
    writing.current = controller
    try {
      await write(
        tag,
        endpoint + '/' + image.id,
        remove ? 'DELETE' : 'PATCH',
        remove ? undefined : { folder_id: target },
        controller.signal,
      )
    } finally {
      writing.current = null
    }
    if (controller.signal.aborted) return
    pending.current?.abort()
    setLoading(false)
    select(active => (active === image.id ? undefined : active))
    setNotice(remove ? 'deleted' : 'moved')
    if (remove) {
      links.forget(image.id)
      refresh()
    }
    if ((remove || current) && page.images.length === 1 && page.next_cursor) {
      setPage(empty)
      void load()
    } else
      setPage(previous => ({
        ...previous,
        images:
          remove || current
            ? previous.images.filter(item => item.id !== image.id)
            : previous.images.map(row => (row.id === image.id ? { ...row, folder_id: target } : row)),
      }))
  }
  return { page, loading, failed, notice, index, select, next, change, load, links, gallery }
}
export type Collection = ReturnType<typeof useImages>
