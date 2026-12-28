import { processFile } from './process-file'
import { dimensions, inspect, limits } from '@gofurry/browser/gallery-image'

export type Entry = {
  id: number
  file: File
  preview?: Blob
  mime?: string
  error?:
    | 'failed'
    | 'zero'
    | 'unsupported'
    | 'damaged'
    | 'dimensions'
    | 'large'
    | 'image_memory'
    | 'heic_unavailable'
    | 'duplicate'
  duplicateOf?: number
}

async function identical(a: File, b: File, signal: AbortSignal) {
  if (a === b) return true
  const chunk = 65536
  for (let i = 0; i < a.size; i += chunk) {
    signal.throwIfAborted()
    const left = new Uint8Array(await a.slice(i, i + chunk).arrayBuffer())
    const right = new Uint8Array(await b.slice(i, i + chunk).arrayBuffer())
    if (!left.every((v, index) => v === right[index])) return false
  }
  return true
}

// The shared validator deliberately returns one error. Refine the local hint
// for a rejected file only, without decoding it or changing the admission rules.
async function rejected(file: File): Promise<Entry['error']> {
  const head = await file
    .slice(0, 512)
    .arrayBuffer()
    .catch(() => null)
  if (!head) return 'failed'
  const sig = String.fromCharCode(...new Uint8Array(head))
  if (sig.startsWith('\x89PNG') && head.byteLength >= 24) {
    const header = new DataView(head)
    const w = header.getUint32(16),
      h = header.getUint32(20)
    if (w && h && !dimensions(w, h)) return 'dimensions'
    if (sig.includes('acTL')) return 'unsupported'
  }
  if (
    (sig.startsWith('RIFF') && sig.includes('ANIM')) ||
    (sig.slice(4, 8) === 'ftyp' && sig.includes('avis'))
  )
    return 'unsupported'
  if (/^GIF8|^BM/.test(sig)) return 'unsupported'
  if (/^\x89PNG|^\xff\xd8|^RIFF....WEBP|^....ftyp/s.test(sig) || /\.(png|webp|jpe?g|avif)$/i.test(file.name))
    return 'damaged'
  return 'unsupported'
}

// Only a small raster survives each local check. Leave hashing and WebP derivatives to the upload queue.
export async function check(entry: Entry, previous: Entry[], signal: AbortSignal): Promise<Entry> {
  const { file } = entry
  if (!file.size) return { ...entry, error: 'zero' }
  if (file.size > limits.original) return { ...entry, error: 'large' }
  try {
    for (const row of previous) {
      if (
        row.preview &&
        row.file.size === file.size &&
        row.file.name === file.name &&
        (await identical(file, row.file, signal))
      )
        return { ...entry, error: 'duplicate', duplicateOf: row.id }
    }
    const info = await inspect(file.stream(), file.size, undefined, undefined, signal)
    signal.throwIfAborted()
    if (info.mime === 'image/heic' || info.width * info.height > 36e6) {
      return { ...entry, mime: info.mime, preview: await processFile(file, signal, info) }
    }
    const scale = Math.min(1, 104 / Math.max(info.width, info.height))
    const canvas = document.createElement('canvas')
    canvas.width = Math.max(1, Math.round(info.width * scale))
    canvas.height = Math.max(1, Math.round(info.height * scale))
    const blob = file.slice(0, file.size, info.mime)
    let source: ImageBitmap | HTMLImageElement | undefined
    let url = ''
    try {
      if (typeof createImageBitmap === 'function') {
        source = await createImageBitmap(blob, {
          resizeWidth: canvas.width,
          resizeHeight: canvas.height,
          imageOrientation: 'from-image',
        })
      } else {
        source = new Image()
        source.src = url = URL.createObjectURL(blob)
        await source.decode()
      }
      signal.throwIfAborted()
      const context = canvas.getContext('2d')
      if (!context) throw Error('canvas')
      context.drawImage(source, 0, 0, canvas.width, canvas.height)
      const preview = await new Promise<Blob | null>(resolve => canvas.toBlob(resolve))
      return preview ? { ...entry, mime: info.mime, preview } : { ...entry, error: 'failed' }
    } finally {
      if (source && 'close' in source) source.close()
      if (url) URL.revokeObjectURL(url)
      canvas.width = canvas.height = 0
    }
  } catch (error) {
    if (error instanceof Error && (error.message === 'image_memory' || error.message === 'heic_unavailable'))
      return { ...entry, error: error.message }
    return {
      ...entry,
      error:
        error instanceof Error &&
        (error.message === 'invalid_image' ||
          error.name === 'InvalidStateError' ||
          error.name === 'EncodingError')
          ? await rejected(file)
          : 'failed',
    }
  }
}
