import {shareMedia} from '../../../packages/browser/share-media'
import { readGallery } from './read'
import { gallery, type GalleryEnv } from './gallery'
import { verify } from './authorization'
import { profileMedia, coverUpload } from './cover'
import { validWebP } from './webp'

interface Env extends GalleryEnv {
  AVATARS: R2Bucket
  ENVIRONMENT: string
  ALLOWED_ORIGINS: string
  UPLOAD_SIGNING_KEY: string
}

const limit = 1024 * 1024
const files = [
  ['small', 64, 32],
  ['medium', 256, 128],
  ['large', 512, 512],
] as const

async function readImages(request: Request) {
  const media = request.headers.get('Content-Type') ?? ''
  const boundary =
    /^multipart\/form-data;\s*boundary=(?:"([a-z0-9'()+_,.\/:=?-]{1,70})"|([a-z0-9'()+_.-]{1,70}))$/i.exec(media)
  if (!request.body || !boundary || request.headers.has('Content-Encoding')) return 400
  const length = request.headers.get('Content-Length')
  if (length !== null && !/^[1-9][0-9]*$/.test(length)) return 400
  if (Number(length) > limit) return 413
  const data = new Uint8Array(length ? Number(length) : limit)
  const reader = request.body.getReader()
  let used = 0
  for (;;) {
    const { done, value } = await reader.read()
    if (done) break
    if (used + value.length > data.length) {
      await reader.cancel()
      return 413
    }
    data.set(value, used)
    used += value.length
  }
  if (length && used !== data.length) return 400
  const marker = '--' + (boundary[1] ?? boundary[2])
  const ascii = new TextDecoder()
  if (ascii.decode(data.subarray(0, marker.length + 2)) !== marker + '\r\n') return 400
  const tail = ascii.decode(data.subarray(Math.max(0, used - marker.length - 6), used))
  if (!tail.endsWith('\r\n' + marker + '--\r\n') && !tail.endsWith('\r\n' + marker + '--')) return 400
  const form = await new Response(data.subarray(0, used), { headers: { 'Content-Type': media } }).formData()
  if (Array.from(form.keys()).length !== files.length) return 400
  const images = []
  for (const [field, size, kib] of files) {
    const file = form.get(field)
    if (!(file instanceof File) || file.type !== 'image/webp') return 400
    if (file.size > kib * 1024) return 413
    const bytes = await file.arrayBuffer()
    if (!(await validWebP(bytes, size))) return 422
    images.push({ size, bytes })
  }
  return images
}

export default {
  async fetch(request, env) {
    const headers = new Headers({ 'Cache-Control': 'no-store', Vary: 'Origin' })
    function fail(status: number, error: string) {
      return Response.json({ error }, { status, headers })
    }
    const url = new URL(request.url)
    if (url.pathname.startsWith('/v1/gallery/')) return readGallery(request, url, env)
    if (url.pathname === '/v1/cover' && !url.search)
      return profileMedia(request, env, headers).catch(() => fail(503, 'cover_unavailable'))
    const isCover = url.pathname === '/v1/uploads/cover'
    const sharing=url.pathname==='/v1/shared'
    const isGallery = url.pathname === '/v1/uploads/gallery'
    const method = isGallery ? 'PUT' : 'POST'
    if ((!sharing && !isGallery && !isCover && url.pathname !== '/v1/uploads/avatar') || url.search) return fail(404, 'not_found')
    const origin = request.headers.get('Origin')
    if (!origin || !env.ALLOWED_ORIGINS?.split(',').some(item => item.trim() === origin))
      return fail(403, 'invalid_origin')
    headers.set('Access-Control-Allow-Origin', origin)
    if (request.method === 'OPTIONS') {
      if (
        request.headers.get('Access-Control-Request-Method') !== method ||
        request.headers
          .get('Access-Control-Request-Headers')
          ?.split(',')
          .some(h => !['authorization', 'content-type'].includes(h.trim().toLowerCase()))
      )
        return fail(403, 'invalid_preflight')
      // Cache only the method/header permission. Every actual request still
      // validates the caller's Origin and its own short-lived grant.
      if (sharing || isGallery) headers.set('Access-Control-Max-Age', '60')
      headers.set('Access-Control-Allow-Methods', method)
      headers.set('Access-Control-Allow-Headers', 'Authorization, Content-Type')
      return new Response(null, { status: 204, headers })
    }
    if (request.method !== method) {
      headers.set('Allow', method + ', OPTIONS')
      return fail(405, 'method_not_allowed')
    }
    try {
      if(sharing)return await shareMedia(request,headers,env.GALLERY_SIGNING_KEY,false,async key=>{
 const obj=await env.GALLERY.get(key)
 return obj?new Response(obj.body,{headers:{'Content-Length':String(obj.size)}}):new Response(null,{status:404})
 })
      if (isGallery) return await gallery(request, env, headers)
      const upload = await verify(
        request.headers.get('Authorization'),
        env.ENVIRONMENT,
        env.UPLOAD_SIGNING_KEY,
        Date.now() / 1000, isCover,
      )
      if (!upload) return fail(401, 'invalid_upload')
      if (isCover) return await coverUpload(request, env, headers, upload)
      const images = await readImages(request).catch(() => 400)
      if (typeof images === 'number') return fail(images, 'invalid_avatar')
      // Winning the first conditional put is necessary to attempt the rest.
      // Never undo an ambiguous write. The API owns abandoned versions.
      const deadline = Math.min(upload.expires, Date.now() + 15000)
      for (const { size, bytes } of images) {
        if (Date.now() >= deadline) return fail(408, 'upload_expired')
        const timeout = AbortSignal.timeout(deadline - Date.now())
        const put = env.GALLERY.put('staging/' + upload.prefix + size + '.webp', bytes, {
          onlyIf: new Headers({ 'If-None-Match': '*' }),
          httpMetadata: { contentType: 'image/webp', cacheControl: 'private, no-store' },
        })
        const result = await Promise.race([
          put,
          new Promise<never>((_, reject) =>
            timeout.addEventListener('abort', () => reject(new Error('storage timeout')), { once: true }),
          ),
        ])
        if (!result) return fail(409, 'upload_used')
        // A replay may race promotion. Check after acquiring the first private
        // slot so it cannot recreate staging after the committed copy was removed.
        if (size === 64 && await env.AVATARS.head(upload.prefix + '64.webp')) {
          await env.GALLERY.delete('staging/' + upload.prefix + '64.webp')
          return fail(409, 'upload_used')
        }
      }
      if (Date.now() >= deadline) return fail(408, 'upload_expired')
      return Response.json({ receipt: await upload.complete() }, { headers })
    } catch {
      return fail(503, 'upload_unavailable')
    }
  },
} satisfies ExportedHandler<Env>
