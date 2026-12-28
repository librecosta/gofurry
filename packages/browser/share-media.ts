import { rewriteImage } from './gallery-privacy'
const enc = new TextEncoder()
const decode = (s: string) =>
  Uint8Array.from(atob(s.replaceAll('-', '+').replaceAll('_', '/')), c => c.charCodeAt(0))
const hash = async (bytes: ArrayBuffer) =>
  Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', bytes)), x =>
    x.toString(16).padStart(2, '0'),
  ).join('')
async function keyFor(secret: Uint8Array) {
  const prefix = enc.encode('gofurry-share-v1:')
  const raw = new Uint8Array(secret.length + prefix.length)
  raw.set(prefix)
  raw.set(secret, prefix.length)
  return crypto.subtle.importKey('raw', await crypto.subtle.digest('SHA-256', raw), 'AES-GCM', false, [
    'encrypt',
    'decrypt',
  ])
}
// The local adapter supplies a short-lived, server-only S3 request. Production
// accepts only a private R2 key. No visitor input is used as an object path.
export async function shareMedia(
  request: Request,
  headers: Headers,
  secret: string,
  development: boolean,
  read: (key: string) => Promise<Response>,
) {
  headers.set('Cache-Control', 'private, no-store')
  headers.set('X-Content-Type-Options', 'nosniff')
  headers.set('Access-Control-Expose-Headers', 'X-Import-Receipt')
  const deny = (status: number) => new Response(null, { status, headers })
  if (request.method !== 'POST' || !secret) return deny(403)
  try {
    const value = request.headers.get('Authorization') ?? ''
    if (!value.startsWith('Bearer ') || value.length > 4096) return deny(403)
    const token = decode(value.slice(7))
    const key = await keyFor(development ? enc.encode(secret) : decode(secret))
    const payload = await crypto.subtle.decrypt(
      { name: 'AES-GCM', iv: token.slice(0, 12) },
      key,
      token.slice(12),
    )
    const t = JSON.parse(new TextDecoder().decode(payload))
    if (
      !['original', 'thumbnail', 'preview'].includes(t.variant) ||
      (t.variant !== 'original' && !t.strip) ||
      !(t.until * 1000 > Date.now()) ||
      !t.action ||
      !t.key ||
      !t.mime ||
      t.bytes > 95 * 1048576 ||
      (development ? !t.key.startsWith('https://') : !t.key.startsWith('gallery/'))
    )
      return deny(403)
    const input = await read(t.key)
    if (!input.ok || Number(input.headers.get('Content-Length')) !== t.bytes) {
      await input.body?.cancel()
      return deny(404)
    }
    headers.set('Content-Type', t.mime)
    let output: Blob | typeof input.body = input.body
    let digest = t.hash
    if (t.strip) {
      if (t.bytes > 16 * 1048576) {
        await input.body?.cancel()
        return deny(422)
      }
      const data = await input.arrayBuffer()
      if (data.byteLength !== t.bytes || (await hash(data)) !== digest) return deny(422)
      try {
        const clean = await rewriteImage(
          new File([data], 'share', { type: t.mime }),
          'clear',
          request.signal,
          undefined,
          { mime: t.mime, width: t.width, height: t.height, still: t.variant !== 'original' },
        )
        if (clean.type !== t.mime) return deny(422)
        output = clean
        if (t.action === 'save') digest = await hash(await clean.arrayBuffer())
      } catch {
        return deny(422)
      }
    }
    if (t.action === 'save') {
      const iv = crypto.getRandomValues(new Uint8Array(12))
      const raw = enc.encode(
        JSON.stringify({
          link: t.link,
          item: t.item,
          pinned: t.pinned,
          revision: t.revision,
          adult: t.adult === true,
          deadline: Math.floor(Date.now() / 1000) + 900,
          digest,
        }),
      )
      const sealed = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, raw)
      headers.set(
        'X-Import-Receipt',
        btoa(String.fromCharCode(...iv, ...new Uint8Array(sealed)))
          .replaceAll('+', '-')
          .replaceAll('/', '_')
          .replace(/=+$/, ''),
      )
    }
    return new Response(output, { headers })
  } catch {
    return deny(403)
  }
}
