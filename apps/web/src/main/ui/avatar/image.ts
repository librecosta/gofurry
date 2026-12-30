import { throwIfAborted } from '../../../request-signal'
import { draw, type Crop } from './crop'

export const variants = [
  ['small', 64, 32, .90], ['medium', 256, 128, .90], ['large', 512, 512, .92],
] as const
export type AvatarFiles = Record<typeof variants[number][0], Blob>
export type ImageIssue = 'format' | 'animated' | 'bytes' | 'pixels' | 'small' | 'corrupt' | 'encode' | 'limit'

class ImageError extends Error {
  constructor(readonly issue: ImageIssue) { super(issue) }
}
export function issueOf(error: unknown, fallback: ImageIssue): ImageIssue {
  return error instanceof ImageError ? error.issue : fallback
}

// Inspect actual chunks before asking the browser to allocate a pixel buffer.
export function dimensions(data: DataView, output = false) {
  const length = data.byteLength
  const tag = (i: number) => String.fromCharCode(data.getUint8(i), data.getUint8(i + 1), data.getUint8(i + 2), data.getUint8(i + 3))
  const le = (i: number) => data.getUint32(i, true)
  const corrupt = () => { throw new ImageError('corrupt') }
  if (length < 12) return corrupt()
  if (!output && tag(0).startsWith('GIF')) throw new ImageError('animated')
  if (!output && data.getUint16(0) === 0xffd8) {
    if (data.getUint16(length - 2) !== 0xffd9) return corrupt()
    for (let i = 2; i + 9 < length;) {
      if (data.getUint8(i++) !== 255) return corrupt()
      while (data.getUint8(i) === 255) i++
      const marker = data.getUint8(i++)
      if (marker === 0xda) break
      const size = data.getUint16(i)
      if (size < 2 || i + size > length) return corrupt()
      if ([0xc0, 0xc1, 0xc2].includes(marker)) return [data.getUint16(i + 5), data.getUint16(i + 3)]
      i += size
    }
    return corrupt()
  }
  if (!output && data.getUint32(0) === 0x89504e47 && data.getUint32(4) === 0x0d0a1a0a) {
    if (data.getUint32(8) !== 13 || tag(12) !== 'IHDR') return corrupt()
    for (let i = 33; i + 12 <= length;) {
      const type = tag(i + 4)
      i += data.getUint32(i) + 12
      if (type === 'acTL') throw new ImageError('animated')
      if (type === 'IEND' && i === length) return [data.getUint32(16), data.getUint32(20)]
    }
    return corrupt()
  }
  if (tag(0) !== 'RIFF' || tag(8) !== 'WEBP') throw new ImageError('format')
  if (le(4) + 8 !== length) return corrupt()
  let width = 0, height = 0, canvasW = 0, canvasH = 0
  for (let i = 12; i < length;) {
    const type = tag(i), size = le(i + 4), at = i + 8
    i = at + size + (size & 1)
    if (i > length || !size) return corrupt()
    if (type === 'ANIM' || type === 'ANMF') throw new ImageError('animated')
    if (type === 'VP8X') {
      if (at !== 20 || size !== 10) return corrupt()
      if (data.getUint8(at) & 2) throw new ImageError('animated')
      canvasW = 1 + (le(at + 4) & 0xffffff)
      canvasH = 1 + (le(at + 6) >>> 8)
    } else if (type === 'VP8 ') {
      if (width || size < 10 || data.getUint8(at + 3) !== 0x9d || data.getUint16(at + 4) !== 0x012a) return corrupt()
      width = data.getUint16(at + 6, true) & 0x3fff
      height = data.getUint16(at + 8, true) & 0x3fff
    } else if (type === 'VP8L') {
      if (width || size < 5 || data.getUint8(at) !== 0x2f) return corrupt()
      const bits = le(at + 1)
      width = 1 + (bits & 0x3fff)
      height = 1 + ((bits >>> 14) & 0x3fff)
    } else if (output && type !== 'ICCP' && type !== 'ALPH') return corrupt()
  }
  if (!width || !height || (canvasW && (width !== canvasW || height !== canvasH))) return corrupt()
  return [width, height]
}

// Only an actual non-opaque pixel warrants offering a background. Bound
// readback memory independently of the source dimensions.
export function hasTransparency(source: ImageBitmap) {
  const tile = document.createElement('canvas')
  tile.width = Math.min(source.width, 1024)
  tile.height = Math.min(source.height, 512)
  const ctx = tile.getContext('2d', { willReadFrequently: true })!
  try {
    for (let y = 0; y < source.height; y += tile.height) {
      for (let x = 0; x < source.width; x += tile.width) {
        const w = Math.min(tile.width, source.width - x)
        const h = Math.min(tile.height, source.height - y)
        ctx.clearRect(0, 0, w, h)
        ctx.drawImage(source, x, y, w, h, 0, 0, w, h)
        const { data } = ctx.getImageData(0, 0, w, h)
        for (let i = 3; i < data.length; i += 4) if (data[i] !== 255) return true
      }
    }
    return false
  } finally {
    tile.width = tile.height = 0
  }
}

export async function openAvatar(file: Blob, signal: AbortSignal) {
  if (file.size > 20 * 1024 * 1024) throw new ImageError('bytes')
  throwIfAborted(signal)
  const data = new DataView(await file.arrayBuffer())
  const [w, h] = dimensions(data)
  const jpeg = data.getUint16(0) === 0xffd8
  if (w * h > 32_000_000) throw new ImageError('pixels')
  if (Math.min(w, h) < 128) throw new ImageError('small')
  throwIfAborted(signal)
  // Use the default orientation. Chromium 90 rejects the explicit 'from-image' enum.
  const source = await createImageBitmap(file)
  const matches = (source.width === w && source.height === h) || (source.width === h && source.height === w)
  try {
    throwIfAborted(signal)
    if (!matches) throw new ImageError('corrupt')
    return { bitmap: source, transparent: !jpeg && hasTransparency(source) }
  } catch (error) {
    source.close()
    throw error
  }
}

function validOutput(data: ArrayBuffer, size: number) {
  try {
    const [w, h] = dimensions(new DataView(data), true)
    return w === size && h === size
  } catch {
    return false
  }
}

export async function encodeAvatar(source: ImageBitmap, crop: Crop, background: string, signal: AbortSignal) {
  const canvas = document.createElement('canvas')
  const result = {} as AvatarFiles
  try {
    for (const [key, size, kib, quality] of variants) {
      throwIfAborted(signal)
      canvas.width = canvas.height = size
      draw(canvas, source, crop, background)
      for (const q of [quality, .84, .76, .66]) {
        const blob = await new Promise<Blob | null>(resolve => canvas.toBlob(resolve, 'image/webp', q))
        throwIfAborted(signal)
        if (!blob || blob.type !== 'image/webp') throw new ImageError('encode')
        if (blob.size > kib * 1024) continue
        if (!validOutput(await blob.arrayBuffer(), size)) throw new ImageError('encode')
        result[key] = blob
        break
      }
      if (!result[key]) throw new ImageError('limit')
    }
    throwIfAborted(signal)
    return result
  } finally {
    canvas.width = canvas.height = 0
  }
}
