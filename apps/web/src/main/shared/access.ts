import { segment } from '../../../../workspace/src/features/resources/volume'
export type Photo = {
  id: string
  name: string
  author: string
  source: string
  mime: string
  bytes: number
  width: number
  height: number
  path: string[]
  animated: boolean
  grant: string
}
export type Data = {
  title: string
  description: string
  identity: string
  kind: string
  items: Photo[]
  total: number
  bulk: boolean
  download: string
  strip: boolean
  save: boolean
  gate?: string
  proof?: string
  endpoint: string
}
export type Load = (
  r: { action: string; page?: number; asset?: string; password?: string },
  s?: AbortSignal,
) => Promise<Data>
const messages: Record<string, string[]> = {
  restricted: ['此分享暂不可用', 'This link is unavailable.'],
  missing: ['内容已移除或链接不可用', 'This link is unavailable.'],
  paused: ['分享已暂停', 'Sharing is paused.'],
  expired: ['分享已过期', 'This link has expired.'],
  revoked: ['分享已撤销', 'This link was revoked.'],
  adult: ['此分享需要成人内容确认。', 'Confirm adult content access to continue.'],
  password: ['请输入访问密码', 'Enter the access password.'],
  wrong: ['访问密码不正确', 'Incorrect password.'],
  rate: ['操作频繁，请稍后重试。', 'Too many requests. Try again later.'],
  privacy: ['此文件无法安全清理，未提供原件。', 'Metadata could not be removed. No original was provided.'],
  error: ['加载失败，请重试。', 'Could not load. Please retry.'],
  trash: ['重复图片在回收站中。', 'Already in trash.'],
  pending: ['重复图片在待清理区。', 'Already pending removal.'],
  album_failed: ['图片已在图库，加入相册失败。', 'Image in library, could not add to album.'],
  credit_failed: ['已保存，作者信息同步失败。', 'Saved without author credit.'],
  storage_limit: ['图库容量不足。', 'Not enough storage.'],
  weekly_bytes_limit: ['本周上传容量不足。', 'Weekly upload limit reached.'],
  weekly_files_limit: ['本周上传数量不足。', 'Weekly file limit reached.'],
  gallery_changed: ['图片或分享已变化。', 'Photo or link changed.'],
  session_changed: ['账户已变更，请刷新。', 'Account changed. Please reload.'],
}
export const label = (z: boolean, key: string) => (messages[key] ?? messages.error)[z ? 0 : 1]
export const stateKey = 'gf-share-return'
export function extension(p: Photo) {
  return p.mime === 'image/jpeg' ? 'jpg' : p.mime.split('/')[1]
}
export function filename(p: Photo) {
  return segment(
    { name: (p.name?.replace(/\.[^.]+$/, '') || 'GoFurry') + '.' + extension(p), id: p.id.slice(0, 12) },
    true,
  )
}
export function safeGet(store: 'localStorage' | 'sessionStorage', key: string) {
  try {
    return window[store].getItem(key)
  } catch {
    return null
  }
}
export function saveBlob(file: Blob, name: string) {
  const a = document.createElement('a')
  a.href = URL.createObjectURL(file)
  a.download = name
  a.click()
  setTimeout(() => URL.revokeObjectURL(a.href), 30000)
}
export async function media(data: Data, grant: string, signal?: AbortSignal) {
  const response = await fetch(data.endpoint, {
    method: 'POST',
    headers: { Authorization: 'Bearer ' + grant },
    signal,
    redirect: 'error',
    credentials: 'omit',
    referrerPolicy: 'no-referrer',
    cache: 'no-store',
  })
  if (!response.ok)
    throw Error(response.status === 422 ? 'privacy' : response.status === 429 ? 'rate' : 'error')
  return { blob: await response.blob(), receipt: response.headers.get('X-Import-Receipt') }
}
export async function fetchPicture(load: Load, p: Photo, action: string, signal?: AbortSignal) {
  const page = await load({ asset: p.id, action }, signal)
  if (!page.items?.length) throw Error(page.gate ?? 'missing')
  if (page.items[0].id !== p.id || page.items[0].mime !== p.mime) throw Error('gallery_changed')
  return media(page, page.items[0].grant, signal)
}
