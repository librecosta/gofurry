import { request } from '@gofurry/account/client'
import type { Link, Picture, Use } from './images'

import { endpoint } from './imagePage'

const valid = (link?: Link) => link && Date.parse(link.expires_at) > Date.now() + 5000
// One signed shell owns this cache. Keep only a bounded set of recent links.
export class ImageLinks {
  private cache = new Map<string, Link>()
  private pending = new Map<string, { op: AbortController; result: Promise<Link>; users: number }>()
  private remember(key: string, link: Link) {
    if (this.cache.size >= 300) this.cache.delete(this.cache.keys().next().value!)
    this.cache.set(key, link)
  }
  forget(id: string) {
    for (const key of this.cache.keys()) if (key.startsWith(id + ':')) this.cache.delete(key)
    for (const [key, entry] of this.pending) {
      if (!key.startsWith(id + ':')) continue
      entry.op.abort()
      this.pending.delete(key)
    }
  }
  // A content change also invalidates any in-flight signed URL renewals.
  async get(image: Picture, use: Use, tag: string, signal: AbortSignal, renew = false) {
    const key = image.id + ':' + image.content_id + ':' + use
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
      const result = request<Link>(
        endpoint +
          '/' +
          image.id +
          '/access?variant=' +
          query +
          (image.content_id ? '&content_id=' + encodeURIComponent(image.content_id) : ''),
        {
          headers: { 'X-GoFurry-Session': tag },
          signal: op.signal,
        },
      )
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
