import { segment } from '../../../../workspace/src/features/resources/volume'
export type Photo = {
  report?: string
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
  report?: string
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
  destinations: [
    '无法读取保存目录或相册，请重新打开保存窗口。',
    'Could not load folders or albums. Reopen the save dialog.',
  ],
  folder_not_found: [
    '保存目录已不存在，请重新选择。',
    'The destination folder no longer exists. Choose another.',
  ],
  folder_name_taken: ['已有同名文件夹，请更换名称。', 'A folder with that name already exists.'],
  folder_create: [
    '无法创建子目录，请检查目录名称和位置。',
    'Could not create the subfolder. Check its name and location.',
  ],
  import_init: [
    '无法启动图片导入，请刷新页面后重试。',
    'Could not start the import. Reload the page and try again.',
  ],
  share_read: [
    '无法读取分享图片，请重新打开分享后重试。',
    'Could not read the shared photo. Reopen the link and try again.',
  ],
  import_receipt: ['未获得有效的保存授权，请重新打开分享。', 'No valid save authorization. Reopen the link.'],
  import_failed: [
    '图片未能导入图库，请稍后重试。',
    'Could not import the photo into your gallery. Please try again later.',
  ],
  invalid_image: ['无法处理分享图片。', 'Could not process the shared photo.'],
  upload_in_progress: ['相同图片正在上传，请稍后重试。', 'This photo is already uploading. Try again later.'],
  upload_rate_limit: ['上传过于频繁，请稍后重试。', 'Too many uploads. Please try again later.'],
  upload_inactive: ['上传授权已失效，请重新保存。', 'The upload expired. Save again.'],
  upload_rejected: ['存储服务拒绝了图片上传。', 'Storage rejected the image upload.'],
  invalid_receipt: ['上传回执校验失败，请重新保存。', 'Upload verification failed. Save again.'],
  session_inactive: ['登录已失效，请重新登录。', 'Your session expired. Sign in again.'],
  session_changed: ['账户已变更，请刷新。', 'Account changed. Please reload.'],
}
export const label = (z: boolean, key: string, fallback = 'error') =>
  (messages[key] ?? messages[fallback])[z ? 0 : 1]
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
export class DownloadLimit extends Error {
  readonly seconds: number
  constructor(response: Response) {
    super('rate')
    const raw = response.headers.get('Retry-After') ?? ''
    const seconds = /^\d+$/.test(raw) ? Number(raw) : Math.ceil((Date.parse(raw) - Date.now()) / 1000)
    this.seconds = Number.isFinite(seconds) ? Math.max(1, seconds) : 60
  }
}

// Retry only explicit throttling. Preserve the open archive while waiting.
export async function withBackoff<T>(
  action: () => Promise<T>,
  signal: AbortSignal,
  waiting: (seconds: number) => void,
): Promise<T> {
  for (let attempt = 0; ; attempt++) {
    signal.throwIfAborted()
    try {
      return await action()
    } catch (error) {
      if (!(error instanceof DownloadLimit) || attempt >= 2 || error.seconds > 120) throw error
      signal.throwIfAborted()
      waiting(error.seconds)
      await new Promise<void>((resolve, reject) => {
        const timer = setTimeout(() => {
          signal.removeEventListener('abort', stop)
          resolve()
        }, error.seconds * 1000)
        function stop() {
          clearTimeout(timer)
          reject(signal.reason)
        }
        signal.addEventListener('abort', stop, { once: true })
      })
    }
  }
}

export async function media(data: Data, grant: string, signal?: AbortSignal) {
  const response = await fetch(data.endpoint, {
    method: 'POST',
    headers: { Authorization: 'Bearer ' + grant },
    signal,
    redirect: 'error',
    credentials: 'omit',
    referrerPolicy: 'no-referrer',
    // POST responses remain private, no-store at Edge. Request cache
    // bypass also bypasses the browser’s independent preflight cache.
  })
  if (response.status === 429) throw new DownloadLimit(response)
  if (response.status === 401 || response.status === 403) throw Error('expired_grant')
  if (!response.ok) throw Error(response.status === 422 ? 'privacy' : 'error')
  return { blob: await response.blob(), receipt: response.headers.get('X-Import-Receipt') }
}
export async function fetchPicture(load: Load, p: Photo, action: string, signal?: AbortSignal) {
  const page = await load({ asset: p.id, action }, signal)
  if (!page.items?.length) throw Error(page.gate ?? 'missing')
  if (page.items[0].id !== p.id || page.items[0].mime !== p.mime) throw Error('gallery_changed')
  return media(page, page.items[0].grant, signal)
}
