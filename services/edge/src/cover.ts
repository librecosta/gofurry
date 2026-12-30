import { inspect } from '../../../packages/browser/gallery-image'
import { initEmscriptenModule } from '@jsquash/webp/utils.js'
import { defaultOptions } from '@jsquash/webp/meta.js'
import factory, { type WebPModule } from '@jsquash/webp/codec/enc/webp_enc.js'
import encoder from '@jsquash/webp/codec/enc/webp_enc.wasm'
import { decodeStill } from './webp'
import { verifyMAC } from './authorization'

type Env = { ENVIRONMENT: string; GALLERY: R2Bucket; UPLOAD_SIGNING_KEY: string }
const sizes = [2560, 1280, 640] as const

// Server-only capabilities. Never accept an object name, a browser cookie or
// an upload grant for a read/delete. This namespace is outside gallery/.
export async function coverObject(request: Request, env: Env, headers: Headers) {
  const fail = () => new Response(null, { status: 403, headers })
  const parts = request.headers.get('Authorization')?.split('.')
  if (request.method !== 'POST' || request.headers.has('Origin') || parts?.length !== 8) return fail()
  const [version, action, stage, id, uid, start, end, mac] = parts
  if (
    version !== 'Bearer v1' ||
    stage !== env.ENVIRONMENT ||
    !/^cover-(delete|read-(640|1280|2560))$/.test(action) ||
    !/^[a-f0-9-]{36}$/.test(id) ||
    !/^(1|[1-9]\d{7})$/.test(uid) ||
    !(+start <= Date.now() / 1000 && +end === +start + 30 && +end > Date.now() / 1000) ||
    !(await verifyMAC(parts.slice(0, 7).join('.').slice(7), mac, env.UPLOAD_SIGNING_KEY))
  )
    return fail()
  const prefix = uid + '/cover/' + id + '/'
  if (action === 'cover-delete') {
    await env.GALLERY.delete(sizes.map((side) => prefix + side + '.webp'))
    return new Response(null, { status: 204, headers })
  }
  const item = await env.GALLERY.get(prefix + action.slice(11) + '.webp')
  if (!item) return new Response(null, { status: 404, headers })
  headers.set('Content-Type', 'image/webp')
  return new Response(item.body, { headers })
}

let codec: Promise<WebPModule> | undefined
type Pixels = { data: Uint8ClampedArray; width: number; height: number }

// Area averaging from the single normalized master, never from a previous crop.
async function scaled(image: Pixels, side: number) {
  const { width: w, height: h, data } = image
  const scale = side / Math.max(w, h)
  const width = Math.max(1, Math.round(w * scale)),
    height = Math.max(1, Math.round(h * scale))
  const rgba = new Uint8Array(width * height * 4)
  for (let y = 0; y < height; y++) {
    const top = Math.round((y * h) / height),
      bottom = Math.round(((y + 1) * h) / height)
    for (let x = 0; x < width; x++) {
      const left = Math.round((x * w) / width),
        right = Math.round(((x + 1) * w) / width)
      let r = 0,
        g = 0,
        b = 0
      for (let row = top; row < bottom; row++)
        for (let col = left; col < right; col++) {
          const at = (row * w + col) * 4
          r += data[at]
          g += data[at + 1]
          b += data[at + 2]
        }
      const n = (right - left) * (bottom - top),
        out = (y * width + x) * 4
      rgba[out] = Math.round(r / n)
      rgba[out + 1] = Math.round(g / n)
      rgba[out + 2] = Math.round(b / n)
      rgba[out + 3] = 255
    }
  }
  codec ??= initEmscriptenModule<WebPModule>(factory, encoder)
  const result = (await codec).encode(rgba, width, height, { ...defaultOptions, quality: 88, method: 2 })
  if (!result?.length) throw Error('invalid derivative')
  return result
}

// Bound the live decoded/encoder buffers per isolate, not the lifetime of a slow request body.
let processing = false
export async function coverUpload(
  request: Request,
  env: Env,
  headers: Headers,
  grant: {
    prefix: string
    expires: number
    complete: (suffix: string) => Promise<string>
  },
) {
  const fail = (status: number) => new Response(null, { status, headers })
  const length = Number(request.headers.get('Content-Length'))
  if (
    !request.body ||
    !Number.isSafeInteger(length) ||
    length < 26 ||
    length > 6 << 20 ||
    request.headers.get('Content-Type') !== 'image/webp' ||
    request.headers.has('Content-Encoding')
  )
    return fail(422)
  const master = new Uint8Array(length)
  let offset = 0
  const info = await inspect(request.body, length, async (chunk) => {
    master.set(chunk, offset)
    offset += chunk.byteLength
  }).catch(() => null)
  if (!info || offset !== length || info.mime !== 'image/webp' || info.animation) return fail(422)
  const { width, height } = info
  if (Math.max(width, height) > 2560 || width * height > 4194304) return fail(422)
  if (processing) return fail(503)
  processing = true
  try {
    const image = await decodeStill(master.buffer, width, height)
    if (!image) return fail(422)
    for (let i = 3; i < image.data.length; i += 4) if (image.data[i] !== 255) return fail(422)
    // Store only an opaque VP8/VP8L payload. Canvas may have inserted an ICC profile.
    const view = new DataView(master.buffer)
    let at = 12
    while (at + 8 <= length && ![0x56503820, 0x5650384c].includes(view.getUint32(at))) {
      const bytes = view.getUint32(at + 4, true)
      at += 8 + bytes + (bytes & 1)
    }
    if (at + 8 > length) return fail(422)
    master.copyWithin(12, at)
    const clean = master.subarray(0, length - at + 12)
    view.setUint32(4, clean.length - 8, true)
    const deadline = Math.min(grant.expires, Date.now() + 15000)
    for (const side of sizes) {
      const bytes = Math.max(width, height) > side ? await scaled(image, side) : clean
      if (Date.now() >= deadline) return fail(408)
      const result = await env.GALLERY.put(grant.prefix + side + '.webp', bytes, {
        onlyIf: new Headers({ 'If-None-Match': '*' }),
        httpMetadata: { contentType: 'image/webp', cacheControl: 'private, no-store' },
      })
      if (!result) return fail(409)
    }
    if (Date.now() >= deadline) return fail(408)
    return Response.json(
      { width, height, receipt: await grant.complete('-' + width + 'x' + height) },
      { headers },
    )
  } finally {
    processing = false
  }
}
