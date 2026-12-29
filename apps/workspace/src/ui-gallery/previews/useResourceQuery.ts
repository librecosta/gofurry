import { useMemo, useState } from 'react'
import type { Resource } from './inspectorResources'

export const orders = {
  newest: ['最新添加', 'Newest first'],
  oldest: ['最早添加', 'Oldest first'],
  name_asc: ['文件名升序', 'Name ascending'],
  name_desc: ['文件名降序', 'Name descending'],
  size_desc: ['文件大小降序', 'Largest first'],
  size_asc: ['文件大小升序', 'Smallest first'],
} as const
export type Order = keyof typeof orders
export type ResourceQuery = ReturnType<typeof useResourceQuery>

export function useResourceQuery(collection: Resource[], zh: boolean) {
  const [search, setSearch] = useState('')
  const [order, setOrder] = useState<Order>('newest')
  const [filters, setFilters] = useState<string[]>([])
  const groups = useMemo(
    () => [
      {
        name: zh ? '格式' : 'Format',
        options: [
          ['webp', 'WebP'],
          ['png', 'PNG'],
          ['jpg', 'JPEG'],
        ],
      },
      {
        name: zh ? '来源' : 'Source',
        options: [
          ['private', zh ? '私人上传' : 'Private upload'],
          ['USFWS', 'USFWS'],
        ],
      },
      {
        name: zh ? '标签' : 'Tag',
        options: ['Forest', 'Sunset', 'Sea', 'Portrait', 'Landscape', 'Fox'].map(tag => [tag, tag]),
      },
    ],
    [zh],
  )
  const applied = groups.flatMap(({ name, options }) =>
    options
      .filter(([id]) => filters.includes(id))
      .map(([id, text]) => {
        const label = name + ' · ' + text
        return { id, label, removeLabel: (zh ? '移除 ' : 'Remove ') + label }
      }),
  )
  const rows = useMemo(() => {
    const term = search.trim().toLowerCase()
    const matching = collection.filter(item => item.name.toLowerCase().includes(term))
    // A folder is not an image match. Keep the folder strip ahead of sorted pictures.
    const folders = filters.length ? [] : matching.filter(item => item.kind === 'folder')
    const [formats, sources, tags] = groups.map(group =>
      group.options.map(([id]) => id).filter(id => filters.includes(id)),
    )
    const photos = matching
      .filter(item => item.kind === 'image')
      .filter(
        item =>
          (!formats.length || formats.includes(item.format)) &&
          (!sources.length || sources.includes(item.source)) &&
          (!tags.length || tags.some(tag => item.tags.includes(tag))),
      )
    if (order === 'name_asc' || order === 'name_desc') {
      const collator = new Intl.Collator(zh ? 'zh' : 'en', { numeric: true, sensitivity: 'base' })
      const compare = (a: Resource, b: Resource) =>
        collator.compare(a.name, b.name) * (order === 'name_asc' ? 1 : -1)
      folders.sort(compare)
      photos.sort(compare)
    } else if (order === 'newest' || order === 'oldest') {
      photos.sort((a, b) => (a.addedAt - b.addedAt) * (order === 'newest' ? -1 : 1))
    } else {
      photos.sort((a, b) => {
        if (a.bytes === undefined || b.bytes === undefined)
          return Number(a.bytes === undefined) - Number(b.bytes === undefined)
        return (a.bytes - b.bytes) * (order === 'size_asc' ? 1 : -1)
      })
    }
    return [...folders, ...photos]
  }, [collection, search, order, filters, groups, zh])
  const count = rows.filter(item => item.kind === 'image').length.toLocaleString(zh ? 'zh' : 'en')
  return { count, search, setSearch, order, setOrder, filters, setFilters, applied, groups, rows }
}
