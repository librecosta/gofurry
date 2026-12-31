const encoder = new TextEncoder()
const upload =
  /^v1\.(avatar|cover)-upload\.(development|production)\.([0-9a-f]{8}-[0-9a-f]{4}-7[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12})\.(1|[1-9][0-9]{7})\.([1-9][0-9]{9})\.([1-9][0-9]{9})$/

export function encode(bytes: ArrayBuffer) {
  return btoa(String.fromCharCode(...new Uint8Array(bytes)))
    .replaceAll('+', '-')
    .replaceAll('/', '_')
    .replace(/=+$/, '')
}

function decode(s: string) {
  if (!/^[A-Za-z0-9_-]{43}$/.test(s)) return null
  const bytes = Uint8Array.from(atob(s.replaceAll('-', '+').replaceAll('_', '/') + '='), (c) =>
    c.charCodeAt(0),
  )
  return encode(bytes.buffer) === s ? bytes : null
}

export async function verify(header: string | null, environment: string, secret: string, now: number, isCover = false) {
  if (!header?.startsWith('Bearer ') || header.length > 180) return null
  const dot = header.lastIndexOf('.')
  const payload = header.slice(7, dot)
  const match = upload.exec(payload)
  if (!match || match[1] !== (isCover ? 'cover' : 'avatar') || match[2] !== environment) return null
  const [, purpose, , id, uid, issued, expires] = match
  if (+expires !== +issued + 300 || +issued > now || now >= +expires) return null
  const key = await verifyMAC(payload, header.slice(dot + 1), secret)
  if (!key) return null
  return {
    prefix: `${uid}/${purpose}/${id}/`,
    expires: +expires * 1000,
    async complete(suffix = '') {
      const receipt = `v1.${purpose}-complete${suffix}.${environment}.${id}.${uid}.${issued}.${+issued + 900}`
      return receipt + '.' + encode(await crypto.subtle.sign('HMAC', key, encoder.encode(receipt)))
    },
  }
}

export async function verifyMAC(payload: string, raw: string, secret: string) {
  const signature = decode(raw)
  if (!signature) return null
  const bytes = decode(secret)
  if (!bytes) throw new Error('invalid configuration')
  const key = await crypto.subtle.importKey('raw', bytes, { name: 'HMAC', hash: 'SHA-256' }, false, [
    'verify',
    'sign',
  ])
  if (!(await crypto.subtle.verify('HMAC', key, signature, encoder.encode(payload)))) return null
  return key
}
