import { useMemo, useEffect, useRef, useState, type MouseEvent } from 'react'
import { AccountError, request, write } from '@gofurry/account/client'
import type { Picture } from '../images/images'
import type { Locale } from '../../../i18n/preferences'
import { imageText } from '../images/image-text'
import { organizeText } from './organize-text'

export type Tag = { id: string; name: string }
export const initialFilters = {
  protected: '',
  author: '',
  host: '',
  orientation: '',
  mime: '',
  tags: [] as string[],
}
export type Filters = typeof initialFilters

export function useLibrary(gallery: { tag?: string; sessionChanged: (reason: unknown) => boolean }) {
  const [tags, setTags] = useState<Tag[]>([])
  const [status, setStatus] = useState<'loading' | 'ready' | 'error'>('loading')
  const controller = useRef<AbortController | null>(null)
  const { tag } = gallery
  async function load() {
    if (!tag) return
    controller.current?.abort()
    const op = new AbortController()
    controller.current = op
    setStatus('loading')
    try {
      const data = await request<{ tags: Tag[] }>('gallery/tags', {
        headers: { 'X-GoFurry-Session': tag },
        signal: op.signal,
      })
      if (!op.signal.aborted) {
        setTags(data.tags)
        setStatus('ready')
      }
    } catch (error) {
      if (!op.signal.aborted && !gallery.sessionChanged(error)) setStatus('error')
    }
  }
  useEffect(() => {
    // Match the folder loader: Strict Mode immediately disposes the first mount.
    let mounted = true
    queueMicrotask(() => {
      if (mounted) void load()
    })
    return () => {
      mounted = false
      controller.current?.abort()
    }
  }, [tag])
  async function save(name: string | null, id?: string) {
    if (!tag || !controller.current) return
    const signal = controller.current.signal
    const result = await write<Tag>(
      tag,
      'gallery/tags' + (id ? '/' + id : ''),
      !id ? 'POST' : name === null ? 'DELETE' : 'PATCH',
      name === null ? undefined : { name },
      signal,
    )
    if (signal.aborted) return
    setTags(rows => {
      const next = rows.filter(row => row.id !== id)
      if (result) next.push(result)
      return next.sort((a, b) => a.name.localeCompare(b.name))
    })
    return result
  }
  return { tags, status, load, save }
}

export function useSelection(images: Picture[], resume?: { selecting: boolean; picked: Set<string> }) {
  const [active, setActive] = useState(resume?.selecting ?? false)
  const [picked, setPicked] = useState(resume?.picked ?? new Set<string>())
  const anchor = useRef<string | undefined>(undefined)
  const rows = useMemo(() => (picked.size ? images.filter(row => picked.has(row.id)) : []), [images, picked])
  useEffect(() => {
    if (rows.length !== picked.size) setPicked(new Set(rows.map(row => row.id)))
    if (anchor.current && !images.some(row => row.id === anchor.current)) anchor.current = undefined
  }, [images])
  function reset(on = false) {
    setActive(on)
    setPicked(new Set())
    anchor.current = undefined
  }
  function click(
    e: Pick<MouseEvent, 'ctrlKey' | 'metaKey' | 'shiftKey'>,
    id: string,
    open: (id: string) => void,
  ) {
    if (!active && !e.ctrlKey && !e.metaKey && !e.shiftKey) {
      open(id)
      return
    }
    setActive(true)
    const next = new Set(picked)
    const start = e.shiftKey ? images.findIndex(row => row.id === anchor.current) : -1
    if (e.shiftKey && start !== -1) {
      const end = images.findIndex(row => row.id === id)
      for (const item of images.slice(Math.min(start, end), Math.max(start, end) + 1)) next.add(item.id)
    } else {
      if (next.has(id)) next.delete(id)
      else next.add(id)
      anchor.current = id
    }
    setPicked(next)
  }
  return {
    active,
    picked,
    rows,
    click,
    reset,
    all: () => {
      setActive(true)
      setPicked(new Set(images.map(row => row.id)))
    },
  }
}

export function problem(error: unknown, locale: Locale) {
  const text = organizeText[locale]
  if (error instanceof AccountError) {
    if (error.status === 404 || error.message === 'gallery_changed') return text.conflict
    switch (error.message) {
      case 'invalid_author':
      case 'invalid_source':
      case 'invalid_tag_name':
      case 'tag_name_taken':
      case 'tag_limit':
      case 'image_tag_limit':
        return text[error.message]
    }
  }
  return imageText[locale].error
}
