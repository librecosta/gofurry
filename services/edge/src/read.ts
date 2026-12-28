import { extensions, limits, type Format, type Variant } from '../../../packages/browser/gallery-image'
import { encode, verifyMAC } from './authorization'
import { hex, uuid, type GalleryEnv } from './gallery'

type ReadEnv = GalleryEnv & { ALLOWED_ORIGINS: string }
const encoder = new TextEncoder()
function downloadName(value: string) {
  if (!/^[A-Za-z0-9_-]{1,1366}$/.test(value)) return
  const raw = Uint8Array.from(atob(value.replaceAll('-', '+').replaceAll('_', '/')), c => c.charCodeAt(0))
  const name = new TextDecoder('utf-8', { fatal: true }).decode(raw)
  if (!name.trim() || name === '.' || name === '..' || /[\\/\p{Cc}]/u.test(name) || raw.length > 1024) return
  return encodeURIComponent(name).replace(/['()*]/g, c => '%' + c.charCodeAt(0).toString(16).toUpperCase())
}

async function authorize(url: URL, env: GalleryEnv) {
  const token = url.searchParams.get('token')
  if (!token || token.length > 2048 || url.search !== '?token=' + token) return
  const fields = token.split('.')
  if (fields.length !== 16) return
  const [
    version,
    purpose,
    environment,
    owner,
    content,
    variant,
    mode,
    path,
    mime,
    size,
    hash,
    name,
    issued,
    expires,
    nonce,
    mac,
  ] = fields
  if (
    version !== 'v1' ||
    purpose !== 'gallery-read' ||
    environment !== env.ENVIRONMENT ||
    !['development', 'production'].includes(environment) ||
    !uuid.test(owner) ||
    !uuid.test(content) ||
    !Object.hasOwn(limits, variant) ||
    url.pathname !== '/v1/gallery/' + content + '/' + variant ||
    !Object.hasOwn(extensions, mime) ||
    (variant !== 'original' && mime !== 'image/webp') ||
    !/^[1-9]\d{0,7}$/.test(size) ||
    +size > limits[variant as Variant] ||
    !/^[0-9a-f]{64}$/.test(hash) ||
    !/^[1-9]\d{9}$/.test(issued) ||
    !/^[1-9]\d{9}$/.test(expires) ||
    +expires !== +issued + (variant === 'original' ? 300 : 600) ||
    +issued > Date.now() / 1000 ||
    Date.now() / 1000 >= +expires ||
    !/^[A-Z2-7]{26}$/.test(nonce)
  )
    return
  const key = ['gallery', owner, content, variant + '.' + extensions[mime as Format]].join('/')
  if (
    encode(encoder.encode(key).buffer) !== path ||
    !(await verifyMAC(fields.slice(0, -1).join('.'), mac, env.GALLERY_SIGNING_KEY))
  )
    return
  let disposition = 'inline'
  if (mode === 'download' && variant === 'original') {
    const encoded = downloadName(name)
    if (!encoded) return
    disposition =
      'attachment; filename="image.' + extensions[mime as Format] + "\"; filename*=UTF-8''" + encoded
  } else if (mode !== 'inline' || name !== '-') return
  return { key, variant, mime, hash, bytes: +size, expires: +expires, disposition }
}

function byteRange(header: string, bytes: number) {
  const match = /^bytes=(\d*)-(\d*)$/i.exec(header)
  if (!match || (!match[1] && !match[2])) return
  const offset = match[1] ? Number(match[1]) : Math.max(0, bytes - Number(match[2]))
  const last = match[1] && match[2] ? Math.min(bytes - 1, Number(match[2])) : bytes - 1
  if (offset > last) return
  return { offset, length: last - offset + 1 }
}

export async function readGallery(request: Request, url: URL, env: ReadEnv) {
  const headers = new Headers({
    'Cache-Control': 'private, no-store',
    'X-Content-Type-Options': 'nosniff',
    'Referrer-Policy': 'no-referrer',
    'X-Robots-Tag': 'noindex, nofollow',
    Vary: 'Origin',
  })
  const fail = (status: number) => new Response(null, { status, headers })
  const origin = request.headers.get('Origin')
  if (origin) {
    if (!env.ALLOWED_ORIGINS?.split(',').some(item => item.trim() === origin)) return fail(403)
    headers.set('Access-Control-Allow-Origin', origin)
    headers.set(
      'Access-Control-Expose-Headers',
      'Accept-Ranges, Content-Range, Content-Disposition, X-Content-SHA256',
    )
  }
  if (request.method !== 'GET' && request.method !== 'HEAD') {
    headers.set('Allow', 'GET, HEAD')
    return fail(405)
  }
  try {
    const grant = await authorize(url, env)
    if (!grant) return fail(403)
    const { key, mime, bytes, disposition, expires, variant } = grant
    const original = variant === 'original'
    const head = request.method === 'HEAD'
    if (original) headers.set('Accept-Ranges', 'bytes')
    const raw = original && !head && !request.headers.has('If-Range') ? request.headers.get('Range') : null
    const range = raw === null ? undefined : byteRange(raw, bytes)
    if (raw !== null && !range) {
      headers.set('Content-Range', 'bytes */' + bytes)
      return fail(416)
    }
    const object = head ? await env.GALLERY.head(key) : await env.GALLERY.get(key, { range })
    if (!object) return fail(404)
    const remaining = expires - Math.ceil(Date.now() / 1000)
    if (remaining <= 0) return fail(403)
    if (
      object.size !== bytes ||
      object.httpMetadata?.contentType !== mime ||
      (object.checksums.sha256 && hex(object.checksums.sha256) !== grant.hash)
    )
      return fail(502)
    if (range) {
      const actual = object.range
      if (
        !actual ||
        !('offset' in actual) ||
        actual.offset !== range.offset ||
        actual.length !== range.length
      )
        return fail(502)
      headers.set(
        'Content-Range',
        'bytes ' + range.offset + '-' + (range.offset + range.length - 1) + '/' + bytes,
      )
    }
    if (!original)
      headers.set('Cache-Control', 'private, max-age=' + Math.min(remaining, 300) + ', must-revalidate')
    if (original && object.checksums.sha256) headers.set('X-Content-SHA256', grant.hash)
    headers.set('Content-Disposition', disposition)
    headers.set('Content-Type', mime)
    headers.set('Content-Length', String(range?.length ?? bytes))
    return new Response(head ? null : (object as R2ObjectBody).body, { headers, status: range ? 206 : 200 })
  } catch {
    return fail(503)
  }
}
