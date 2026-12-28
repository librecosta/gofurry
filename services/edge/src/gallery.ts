import {
  dimensions,
  extensions,
  inspect,
  limits,
  transferTimeout,
  sides,
  type Variant,
  type Format,
} from '../../../packages/browser/gallery-image'
import { encode, verifyMAC } from './authorization'
import { staticWebP } from './webp'

export type GalleryEnv = { GALLERY: R2Bucket; ENVIRONMENT: string; GALLERY_SIGNING_KEY: string }
export const uuid = /^[a-f0-9]{8}-[a-f0-9]{4}-7[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/
const encoder = new TextEncoder()
export const hex = (buf: ArrayBuffer) =>
  Array.from(new Uint8Array(buf), v => v.toString(16).padStart(2, '0')).join('')

async function authorize(header: string | null, env: GalleryEnv) {
  if (!header?.startsWith('Bearer ') || header.length > 768) return
  const fields = header.slice(7).split('.')
  if (fields.length !== 16 && fields.length !== 17) return
  const motion = fields.length === 17 ? fields[15] : undefined
  if (motion !== undefined && (!/^\d{1,4},\d{1,6},\d{1,10}$/.test(motion) || fields[6] !== 'original')) return
  const signature = fields.pop()!
  const [
    version,
    purpose,
    environment,
    id,
    content,
    account,
    variant,
    path,
    mime,
    size,
    w,
    h,
    sha256,
    issued,
    expires,
  ] = fields
  if (
    version !== 'v1' ||
    purpose !== 'gallery-upload' ||
    environment !== env.ENVIRONMENT ||
    !['production', 'development'].includes(environment) ||
    ![id, content, account].every(s => uuid.test(s)) ||
    !Object.hasOwn(limits, variant) ||
    !Object.hasOwn(extensions, mime) ||
    ![size, w, h, issued, expires].every(s => /^[1-9][0-9]{0,9}$/.test(s)) ||
    !/^[a-f0-9]{64}$/.test(sha256) ||
    +expires !== +issued + 900 ||
    +issued > Date.now() / 1000 ||
    +expires <= Date.now() / 1000
  )
    return
  const kind = variant as Variant
  const bytes = +size,
    width = +w,
    height = +h
  if (
    bytes > limits[kind] ||
    !dimensions(width, height) ||
    (kind !== 'original' && (mime !== 'image/webp' || Math.max(width, height) > sides[kind]))
  )
    return
  const key = ['gallery', account, content, kind + '.' + extensions[mime as Format]].join('/')
  if (encode(encoder.encode(key).buffer) !== path) return
  const signing = await verifyMAC(fields.join('.'), signature, env.GALLERY_SIGNING_KEY)
  if (!signing) return
  const payload = [
    'v1',
    'gallery-complete',
    ...fields.slice(2, 14),
    +issued + 1800,
    ...fields.slice(15),
  ].join('.')
  return {
    id,
    motion,
    key,
    mime,
    bytes,
    width,
    height,
    sha256,
    variant: kind,
    expires: +expires * 1000,
    async receipt() {
      return payload + '.' + encode(await crypto.subtle.sign('HMAC', signing, encoder.encode(payload)))
    },
  }
}

type Grant = NonNullable<Awaited<ReturnType<typeof authorize>>>
const invalid = new Error('invalid_image')
const conflict = new Error('conflict')

// R2 can reject a conditional write before consuming its body. For a retry,
// recheck the incoming stream against both the grant and the stored checksum.
async function upload(body: ReadableStream<Uint8Array>, store: R2Bucket, g: Grant, signal: AbortSignal) {
  const prior = await store.head(g.key)
  signal.throwIfAborted()
  if (
    prior &&
    (prior.customMetadata?.intent !== g.id ||
      prior.size !== g.bytes ||
      prior.httpMetadata?.contentType !== g.mime ||
      !prior.checksums.sha256 ||
      hex(prior.checksums.sha256) !== g.sha256)
  )
    throw conflict
  const stream = prior ? null : new FixedLengthStream(g.bytes)
  const writer = stream?.writable.getWriter()
  const digest = new crypto.DigestStream('SHA-256')
  const hash = digest.getWriter()
  const derived = g.variant === 'original' ? null : new Uint8Array(g.bytes)
  let sent = 0
  const abort = () => {
    void writer?.abort().catch(() => {})
  }
  signal.addEventListener('abort', abort, { once: true })
  const validate = inspect(
    body,
    g.bytes,
    async chunk => {
      signal.throwIfAborted()
      derived?.set(chunk, sent)
      await hash.write(chunk)
      sent += chunk.length
      if (sent === g.bytes) {
        await hash.close()
        if (
          hex(await digest.digest) !== g.sha256 ||
          (derived && !staticWebP(derived.buffer, g.width, g.height))
        )
          throw invalid
        signal.throwIfAborted()
      }
      await writer?.write(chunk)
    },
    g,
    signal,
  ).then(
    () => writer?.close(),
    () => {
      throw invalid
    },
  )
  const put = stream
    ? store.put(g.key, stream.readable, {
        onlyIf: new Headers({ 'If-None-Match': '*' }),
        sha256: g.sha256,
        httpMetadata: { contentType: g.mime, cacheControl: 'private, no-store' },
        customMetadata: { intent: g.id, variant: g.variant },
      })
    : prior
  try {
    const [, stored] = await Promise.all([validate, put])
    if (!stored) throw conflict
    if (stored.size !== g.bytes || (stored.checksums.sha256 && hex(stored.checksums.sha256) !== g.sha256))
      throw Error('storage')
  } catch (e) {
    abort()
    throw e
  } finally {
    signal.removeEventListener('abort', abort)
  }
}

export async function gallery(request: Request, env: GalleryEnv, headers: Headers) {
  const fail = (status: number, error: string) => Response.json({ error }, { status, headers })
  const g = await authorize(request.headers.get('Authorization'), env)
  if (!g) return fail(401, 'invalid_upload')
  const length = request.headers.get('Content-Length')
  if (
    !request.body ||
    request.headers.has('Content-Encoding') ||
    request.headers.has('Cookie') ||
    request.headers.get('Content-Type') !== g.mime ||
    (length !== null && String(g.bytes) !== length)
  )
    return fail(400, 'invalid_resource')
  const deadline = Math.min(g.expires, Date.now() + transferTimeout(g.variant))
  const timeout = AbortSignal.timeout(Math.max(1, deadline - Date.now()))
  const signal = request.signal ? AbortSignal.any([request.signal, timeout]) : timeout
  try {
    await Promise.race([
      upload(request.body, env.GALLERY, g, signal),
      new Promise<never>((_, reject) =>
        signal.addEventListener('abort', () => reject(invalid), { once: true }),
      ),
    ])
    const receipt = await g.receipt()
    if (signal.aborted || Date.now() >= deadline) return fail(408, 'upload_expired')
    return Response.json({ variant: g.variant, receipt }, { headers })
  } catch (e) {
    if (signal.aborted) return fail(408, 'upload_expired')
    if (e === invalid) return fail(422, 'invalid_image')
    if (e === conflict) return fail(409, 'object_conflict')
    return fail(503, 'upload_unavailable')
  }
}
