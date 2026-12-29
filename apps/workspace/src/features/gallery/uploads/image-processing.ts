import { decode, checkMemory } from './decode'
import { inspect, limits, sides, type Variant, type ImageInfo } from '@gofurry/browser/gallery-image'

const quality = { thumbnail: 0.82, preview: 0.88 }
type Metadata = ImageInfo & { bytes: number; sha256: string }
export type Prepared = Record<Variant, { blob: Blob; meta: Metadata }>

async function describe(blob: Blob, signal?: AbortSignal) {
  const info = await inspect(blob.stream(), blob.size, undefined, undefined, signal)
  signal?.throwIfAborted()
  const digest = await crypto.subtle.digest('SHA-256', await blob.arrayBuffer())
  const sha256 = Array.from(new Uint8Array(digest), n => n.toString(16).padStart(2, '0')).join('')
  return { ...info, bytes: blob.size, sha256 }
}

async function derivative(
  source: ImageBitmap | HTMLImageElement,
  original: Metadata,
  kind: keyof typeof sides,
  signal?: AbortSignal,
) {
  const scale = Math.min(1, sides[kind] / Math.max(original.width, original.height))
  const width = Math.max(1, Math.round(original.width * scale))
  const height = Math.max(1, Math.round(original.height * scale))
  const canvas =
    typeof document === 'undefined' ? new OffscreenCanvas(width, height) : document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  try {
    const context = canvas.getContext('2d', { colorSpace: 'srgb' })
    if (!context || !('drawImage' in context)) throw Error('canvas')
    context.imageSmoothingQuality = 'high'
    context.drawImage(source, 0, 0, width, height)
    for (const q of [quality[kind], 0.74, 0.6]) {
      signal?.throwIfAborted()
      const blob = await ('convertToBlob' in canvas
        ? canvas.convertToBlob({ type: 'image/webp', quality: q })
        : new Promise<Blob | null>(resolve => canvas.toBlob(resolve, 'image/webp', q)))
      if (!blob || blob.type !== 'image/webp') throw Error('encoding')
      if (blob.size > limits[kind]) continue
      const meta = await describe(blob, signal)
      if (meta.mime !== 'image/webp' || meta.width !== width || meta.height !== height)
        throw Error('encoding')
      return { blob, meta }
    }
    throw Error('encoding')
  } finally {
    canvas.width = canvas.height = 0
  }
}

export async function prepare(file: File, signal?: AbortSignal): Promise<Prepared> {
  if (file.size > limits.original) throw Error('size')
  const original = await describe(file, signal)
  signal?.throwIfAborted()
  const blob = file.slice(0, file.size, original.mime)
  let source: ImageBitmap | HTMLImageElement | undefined,
    url = ''
  try {
    if (typeof createImageBitmap === 'function') {
      source = await decode(blob, original)
    } else {
      checkMemory(original)
      source = new Image()
      source.src = url = URL.createObjectURL(blob)
      await source.decode()
    }
    if (!('close' in source) && (source.width !== original.width || source.height !== original.height))
      throw Error('dimensions')
    signal?.throwIfAborted()
    const thumbnail = await derivative(source, original, 'thumbnail', signal)
    const preview = await derivative(source, original, 'preview', signal)
    return { original: { blob, meta: original }, thumbnail, preview }
  } finally {
    if (source && 'close' in source) source.close()
    if (url) URL.revokeObjectURL(url)
  }
}

// Pre-confirmation checks never hash the unredacted file or encode upload assets.
export async function review(file: File, info: ImageInfo) {
  checkMemory(info)
  if (typeof OffscreenCanvas === 'undefined' || typeof createImageBitmap === 'undefined')
    throw Error('heic_unavailable')
  const bitmap = await decode(file.slice(0, file.size, info.mime), info)
  const scale = Math.min(1, 104 / Math.max(info.width, info.height))
  const canvas = new OffscreenCanvas(
    Math.max(1, Math.round(info.width * scale)),
    Math.max(1, Math.round(info.height * scale)),
  )
  try {
    const ctx = canvas.getContext('2d')
    if (!ctx) throw Error('canvas')
    ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height)
    return await canvas.convertToBlob()
  } finally {
    bitmap.close()
    canvas.width = canvas.height = 0
  }
}
