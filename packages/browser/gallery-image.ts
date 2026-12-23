import { avifPrimary } from './gallery-avif'

export const limits = { original: 50 << 20, thumbnail: 1 << 20, preview: 8 << 20 }
// Leave room within the original 15-minute grant for the remaining PUTs.
export const transferTimeout = (variant: Variant) => (variant === 'original' ? 600_000 : 120_000)
export const sides = { thumbnail: 480, preview: 1920 }
export const extensions = {
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
  'image/avif': 'avif',
}
export type Format = keyof typeof extensions
export type Variant = keyof typeof limits
type Bytes = Uint8Array
type Sink = (part: Bytes) => Promise<void>

export function dimensions(w: number, h: number) {
  return w > 0 && h > 0 && w <= 16384 && h <= 16384 && w * h <= 36000000
}

function check(ok: unknown): asserts ok {
  if (!ok) throw Error('invalid_image')
}
const text = (b: Bytes, i = 0, n = 4) => String.fromCharCode(...b.subarray(i, i + n))
const view = (b: Bytes) => new DataView(b.buffer, b.byteOffset, b.byteLength)
const le24 = (b: Bytes, i: number) => b[i] + 256 * b[i + 1] + 65536 * b[i + 2]

// One outstanding chunk, with backpressure. The final chunk is held until
// format, dimensions and exact EOF have all been checked.
class Input {
  chunk: Bytes = new Uint8Array()
  pos = 0
  count = 0
  constructor(
    readonly reader: ReadableStreamDefaultReader<Uint8Array>,
    public left: number,
    readonly sink?: Sink,
  ) {}
  async fill() {
    if (this.pos < this.chunk.length) return
    if (this.chunk.length) await this.sink?.(this.chunk)
    const { value } = await this.reader.read()
    check(value && value.length && value.length <= this.left)
    this.chunk = value
    this.pos = 0
  }
  async take(n: number, skip = false) {
    check(n >= 0 && n <= this.left && (skip || n <= 1048576))
    const result = new Uint8Array(skip ? 0 : n)
    for (let at = 0; at < n;) {
      await this.fill()
      const step = Math.min(n - at, this.chunk.length - this.pos)
      if (!skip) result.set(this.chunk.subarray(this.pos, this.pos + step), at)
      this.pos += step
      this.left -= step
      at += step
    }
    return result
  }
  async header(n: number) {
    check(++this.count <= 16384)
    return this.take(n)
  }
  async scan() {
    while (this.left) {
      await this.fill()
      const i = this.chunk.indexOf(255, this.pos)
      const n = (i < 0 ? this.chunk.length : i) - this.pos
      this.left -= n
      this.pos += n
      if (i >= 0) {
        if (i + 1 === this.chunk.length) return
        const code = this.chunk[i + 1]
        if (code !== 0 && (code < 208 || code > 215)) return
        this.pos += 2
        this.left -= 2
      }
    }
  }
}

function orientation(b: Bytes) {
  const d = view(text(b) === 'Exif' ? b.subarray(6) : b)
  const little = d.getUint16(0) === 0x4949
  const u16 = (p: number) => d.getUint16(p, little)
  check((little || u16(0) === 0x4d4d) && u16(2) === 42)
  const offset = d.getUint32(4, little),
    count = u16(offset)
  check(count <= 4096 && offset + 2 + 12 * count <= d.byteLength)
  for (let i = 0; i < count; i++) {
    const p = offset + 2 + i * 12
    if (u16(p) === 274) {
      const value = u16(p + 8)
      check(u16(p + 2) === 3 && d.getUint32(p + 4, little) === 1 && value >= 1 && value <= 8)
      return value >= 5
    }
  }
  return false
}

async function jpeg(s: Input, start: Bytes) {
  let width = 0,
    height = 0,
    swap = false,
    scan = false
  let code = start[3]
  check(start[2] === 255)
  for (;;) {
    if (code === 217) {
      check(scan && !s.left)
      break
    }
    if (code !== 0 && (code < 208 || code > 215)) {
      const n = view(await s.header(2)).getUint16(0) - 2
      if ([192, 193, 194].includes(code)) {
        const b = await s.take(n)
        check(!width && b[0] === 8 && n === 6 + b[5] * 3)
        width = view(b).getUint16(3)
        height = view(b).getUint16(1)
      } else if (code === 225) {
        const b = await s.take(n)
        if (text(b) === 'Exif') swap = orientation(b)
      } else {
        if (code === 218) {
          check(width && n >= 6 && s.left > n + 2)
          scan = true
        }
        await s.take(n, true)
      }
    } else check(scan)
    if (code === 218 || code === 0 || (code >= 208 && code <= 215)) await s.scan()
    check((await s.header(1))[0] === 255)
    do {
      code = (await s.header(1))[0]
    } while (code === 255)
  }
  return { width, height, swap }
}

async function png(s: Input) {
  check(view(await s.take(4)).getUint32(0) === 0x0d0a1a0a)
  let width = 0,
    height = 0,
    swap = false,
    data = 0,
    ended = false
  const deflate: number[] = []
  for (;;) {
    const b = await s.header(8),
      n = view(b).getUint32(0),
      kind = text(b, 4)
    check(/^[a-zA-Z]{4}$/.test(kind) && !['acTL', 'fcTL', 'fdAT'].includes(kind))
    if (data && kind !== 'IDAT') ended = true
    if (kind[0] < 'a') check(['IHDR', 'PLTE', 'IDAT', 'IEND'].includes(kind))
    if (kind === 'IHDR') {
      check(n === 13 && !width)
      const h = view(await s.take(13))
      width = h.getUint32(0)
      height = h.getUint32(4)
      const depth = h.getUint8(8),
        color = h.getUint8(9)
      check(
        [0, 2, 3, 4, 6].includes(color) &&
          ([8, 16].includes(depth) || ([0, 3].includes(color) && [1, 2, 4].includes(depth))) &&
          !(color === 3 && depth === 16),
      )
      check(width && h.getUint8(10) === 0 && h.getUint8(11) === 0 && h.getUint8(12) <= 1)
    } else {
      check(width)
      if (kind === 'eXIf') swap = orientation(await s.take(n))
      else if (kind === 'IDAT') {
        check(!ended)
        const start = await s.take(Math.min(2 - deflate.length, n))
        deflate.push(...start)
        data += n
        await s.take(n - start.length, true)
      } else await s.take(n, true)
    }
    await s.take(4, true)
    if (kind === 'IEND') {
      check(data > 6 && !n && !s.left)
      check(
        (deflate[0] & 15) === 8 &&
          deflate[0] <= 120 &&
          !(deflate[1] & 32) &&
          (deflate[0] * 256 + deflate[1]) % 31 === 0,
      )
      break
    }
  }
  return { width, height, swap }
}

async function webp(s: Input) {
  const header = await s.take(8)
  check(view(header).getUint32(0, true) === s.left + 4 && text(header, 4) === 'WEBP')
  let width = 0,
    height = 0,
    x = 0,
    y = 0,
    swap = false
  while (s.left) {
    const b = await s.header(8),
      kind = text(b),
      n = view(b).getUint32(4, true)
    check(kind !== 'ANIM' && kind !== 'ANMF')
    if (!x && !width) check(kind === 'VP8X' || kind === 'VP8L' || kind === 'VP8 ')
    if (kind === 'VP8X') {
      check(n === 10 && !x && !width)
      const ext = await s.take(n)
      check(!(ext[0] & 0xc3))
      x = le24(ext, 4) + 1
      y = le24(ext, 7) + 1
    } else if (kind === 'VP8 ' || kind === 'VP8L') {
      check(!width)
      const lossless = kind === 'VP8L'
      const h = await s.take(lossless ? 5 : 10)
      check(n > h.length)
      if (lossless) {
        check(h[0] === 47 && !(h[4] & 224))
        const bits = view(h).getUint32(1, true)
        width = (bits & 16383) + 1
        height = ((bits >>> 14) & 16383) + 1
      } else {
        check((h[0] & 17) === 16 && le24(h, 3) === 0x2a019d && le24(h, 0) >>> 5 < n - 10)
        width = view(h).getUint16(6, true) & 16383
        height = view(h).getUint16(8, true) & 16383
      }
      check(width && (!x || (x === width && y === height)))
      await s.take(n - h.length, true)
    } else if (kind === 'EXIF') swap = orientation(await s.take(n))
    else await s.take(n, true)
    if (n & 1) check((await s.take(1))[0] === 0)
  }
  return { width, height, swap }
}

async function avif(s: Input, size: number) {
  let n = size,
    kind = text(await s.header(4)),
    meta: Bytes | undefined
  const total = s.left + 8
  const data: number[][] = []
  check(kind === 'ftyp' && n >= 16 && n <= 4096 && !(n % 4))
  const f = await s.take(n - 8)
  const brands = Array.from({ length: f.length / 4 }, (_, i) => text(f, i * 4))
  check(brands.includes('avif') && !brands.includes('avis') && !brands.includes('msf1'))
  while (s.left) {
    const h = await s.header(8)
    n = view(h).getUint32(0) || s.left + 8
    kind = text(h, 4)
    check(n >= 8 && kind !== 'moov' && kind !== 'moof' && kind !== 'ftyp')
    if (kind === 'meta') {
      check(!meta)
      meta = await s.take(n - 8)
    } else {
      if (kind === 'mdat') data.push([total - s.left, total - s.left + n - 8])
      await s.take(n - 8, true)
    }
  }
  check(meta && data.length)
  return avifPrimary(meta, data)
}

export async function inspect(
  stream: ReadableStream<Uint8Array>,
  bytes: number,
  sink?: Sink,
  expected?: { mime: string; width: number; height: number },
  signal?: AbortSignal,
) {
  check(bytes > 0 && bytes <= limits.original)
  signal?.throwIfAborted()
  const s = new Input(stream.getReader(), bytes, sink)
  const abort = () => {
    void s.reader.cancel().catch(() => {})
  }
  signal?.addEventListener('abort', abort, { once: true })
  try {
    const b = await s.take(4),
      magic = view(b).getUint32(0)
    const mime: Format =
      magic >>> 16 === 0xffd8
        ? 'image/jpeg'
        : magic === 0x89504e47
          ? 'image/png'
          : text(b) === 'RIFF'
            ? 'image/webp'
            : 'image/avif'
    const info = await (mime === 'image/jpeg'
      ? jpeg(s, b)
      : mime === 'image/png'
        ? png(s)
        : mime === 'image/webp'
          ? webp(s)
          : avif(s, magic))
    const { width: w, height: h, swap } = info
    const width = swap ? h : w,
      height = swap ? w : h
    check(dimensions(width, height) && !s.left && (await s.reader.read()).done)
    check(!expected || (mime === expected.mime && width === expected.width && height === expected.height))
    await sink?.(s.chunk)
    return { mime, width, height }
  } finally {
    signal?.removeEventListener('abort', abort)
    await s.reader.cancel().catch(() => {})
    s.reader.releaseLock()
  }
}
