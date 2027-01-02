import { throwIfAborted, withRequestSignal } from '@gofurry/account/request-signal'
export type Asset = { url: string; width: number; height: number; bytes: number; content_type: string }
export type Wallpaper = { id: string; title: string; credit: string; source_url: string; created_at: string; published_at: string; sfw: boolean; preview: Asset; image: Asset }
export type WallpaperPage = { backgrounds: Wallpaper[]; total: number; page: number; page_size: number }
export class WallpaperError extends Error { constructor(public state: string) { super(state) } }
export const safeLink = (value: string) => { try { const u = new URL(value); return u.protocol === 'https:' && !u.username && !u.password ? u.href : undefined } catch { return undefined } }
export async function wallpaperRequest<T>(path: string, signal: AbortSignal): Promise<T> {
  const body = await withRequestSignal([signal], 7000, async requestSignal => {
    const response = await fetch(`/api/v1/start/backgrounds${path}`, { signal: requestSignal, credentials: 'omit' })
    const publicResponse = response.headers.get('x-gofurry-content-mode') === 'SFW'
    if (!publicResponse || !response.ok) {
      await response.body?.cancel()
      throw new WallpaperError(publicResponse && response.status === 404 ? 'removed' : 'unavailable')
    }
    return response.json()
  }).catch(error => {
    if (signal.aborted || error instanceof WallpaperError) throw error
    throw new WallpaperError(error instanceof DOMException && error.name === 'TimeoutError' ? 'timeout' : 'network')
  })
  const valid = (item: Wallpaper) => item && typeof item.id === 'string' && item.sfw === true && [item.preview, item.image].every(a => a && safeLink(a.url) && a.width > 0 && a.height > 0)
  if (Array.isArray(body.backgrounds) ? !body.backgrounds.every(valid) : !valid(body)) throw new WallpaperError('unavailable')
  return body as T
}

const pages = new Map<string, { value: WallpaperPage; at: number }>()
let request: { key: string; abort: AbortController; promise: Promise<WallpaperPage> } | undefined

export function cachedPage(page: number, query: string) {
  const entry = pages.get(page + ':' + query)
  return entry && Date.now() - entry.at < 30000 ? entry.value : null
}

export function cancelPage(page: number, query: string) {
  if (request?.key === page + ':' + query) {
    request.abort.abort()
    request = undefined
  }
}

export function wallpaperPage(page: number, query: string) {
  const key = page + ':' + query
  if (request?.key === key) return request.promise
  const cached = cachedPage(page, query)
  if (cached) return Promise.resolve(cached)
  request?.abort.abort()
  const abort = new AbortController()
  const promise = wallpaperRequest<WallpaperPage>('?page=' + page + '&page_size=9&q=' + encodeURIComponent(query), abort.signal)
    .then(value => {
      throwIfAborted(abort.signal)
      if (pages.size >= 3) pages.delete(pages.keys().next().value!)
      pages.set(key, { value, at: Date.now() })
      return value
    }).finally(() => { if (request?.abort === abort) request = undefined })
  request = { key, abort, promise }
  return promise
}
