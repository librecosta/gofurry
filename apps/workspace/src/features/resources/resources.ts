import { request, write } from '@gofurry/account/client'
export type Selection = { image_ids?: string[]; folder_ids?: string[] }
export type Source = Selection & {
  scope: 'all' | 'selected' | 'protected' | 'pending' | 'plan' | 'trash'
  include_trash?: boolean
  parent_id?: string
  search?: string
  descending?: boolean
  thumbnails?: boolean
}
export type Node = { id: string; name: string }
export type Entry = Node & {
  kind: 'folder' | 'image'
  subtree_bytes?: number
  protected_files?: number
  path: Node[]
  content_id?: string
  deleted_at?: string
  trash_id?: string
  pending_since?: string
  bytes?: number
  protected?: boolean
  sha256?: string
}
export type Page = {
  revision: string
  thumbnails?: Record<string, { url: string; expires_at: string }>
  items: Entry[]
  count: number
  bytes: number
  folders: number
  next?: string
}
export const manifest = (tag: string, source: Source, signal: AbortSignal, after?: string) =>
  write<Page>(tag, 'gallery/images/manifest', 'POST', { ...source, after }, signal)
export async function access(
  tag: string,
  item: Entry,
  variant: 'thumbnail' | 'preview' | 'download' | 'original',
  signal: AbortSignal,
) {
  const params = new URLSearchParams({
    content_id: item.content_id!,
    variant: variant === 'download' ? 'original' : variant,
  })
  if (variant === 'download') params.set('disposition', 'download')
  if (item.deleted_at) params.set('scope', 'trash')
  else if (item.pending_since) params.set('scope', 'pending')
  return (
    await request<{ url: string }>('gallery/images/' + item.id + '/access?' + params, {
      headers: { 'X-GoFurry-Session': tag },
      signal,
    })
  ).url
}
export type Action = 'trash' | 'destroy' | 'empty' | 'purge' | 'unprotect' | 'restore'
export type Effect = {
  snapshot: string
  image_count: number
  folders: number
  bytes: number
  protected: number
  trash_id?: string
}
export const change = (
  tag: string,
  action: Action,
  selection: Selection,
  options: object = {},
  signal?: AbortSignal,
) => write<Effect>(tag, 'gallery/images/lifecycle', 'POST', { ...selection, action, ...options }, signal)
