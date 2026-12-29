import type { ImageInfo } from '@gofurry/browser/gallery-image'
import decoderURL from 'libheif-js/libheif-wasm/libheif-bundle.mjs?url'

type HeifImage = {
  get_width(): number
  get_height(): number
  is_primary(): boolean
  display(pixels: ImageData, done: (data: ImageData | null) => void): void
  free(): void
}

// The replaceable LGPL module is a separate same-origin asset. Instantiate
// it only inside this file's disposable image worker, after native failure.
async function heic(blob: Blob, info: ImageInfo) {
  if (typeof document !== 'undefined' || info.width * info.height > 50_000_000)
    throw Error('heic_unavailable')
  const init = (await import(/* @vite-ignore */ decoderURL)).default
  const lib = await init()
  const images: HeifImage[] = new lib.HeifDecoder().decode(new Uint8Array(await blob.arrayBuffer()))
  try {
    const primary = images.find(i => i.is_primary())
    if (!primary || primary.get_width() !== info.width || primary.get_height() !== info.height)
      throw Error('heic_unavailable')
    const pixels = new ImageData(info.width, info.height)
    await new Promise<void>((ok, fail) =>
      primary.display(pixels, data => (data ? ok() : fail(Error('heic_unavailable')))),
    )
    return await createImageBitmap(pixels, resize(info))
  } finally {
    for (const i of images) i.free()
  }
}

function resize(info: ImageInfo) {
  const factor = Math.min(1, 1920 / Math.max(info.width, info.height))
  return factor === 1
    ? {}
    : {
        resizeWidth: Math.max(1, Math.round(info.width * factor)),
        resizeHeight: Math.max(1, Math.round(info.height * factor)),
        resizeQuality: 'high' as const,
      }
}

// Try a few composited frames when the first frame is almost empty.
async function cover(blob: Blob, info: ImageInfo) {
  type FrameDecoder = {
    decode(options: { frameIndex: number }): Promise<{ image: VideoFrame }>
    close(): void
  }
  const Decoder = (
    globalThis as typeof globalThis & {
      ImageDecoder?: new (options: {
        data: ReadableStream<Uint8Array>
        type: string
        preferAnimation: boolean
      }) => FrameDecoder
    }
  ).ImageDecoder
  if (!Decoder || !info.animation || typeof OffscreenCanvas === 'undefined') return
  const decoder = new Decoder({ data: blob.stream(), type: info.mime, preferAnimation: true })
  const small = new OffscreenCanvas(20, 20),
    ctx = small.getContext('2d', { willReadFrequently: true })
  try {
    if (!ctx) return
    for (let i = 0; i < Math.min(info.animation.frames, 6); i++) {
      const { image } = await decoder.decode({ frameIndex: i })
      try {
        if (image.displayWidth !== info.width || image.displayHeight !== info.height) return
        ctx.clearRect(0, 0, 20, 20)
        ctx.drawImage(image, 0, 0, 20, 20)
        const pixels = ctx.getImageData(0, 0, 20, 20).data
        for (let p = 0; p < pixels.length; p += 4) {
          if (pixels[p + 3] > 32 && Math.min(pixels[p], pixels[p + 1], pixels[p + 2]) < 245)
            return await createImageBitmap(image, resize(info))
        }
      } finally {
        image.close()
      }
    }
  } finally {
    decoder.close()
    small.width = small.height = 0
  }
}

export function checkMemory(info: ImageInfo) {
  const pixels = info.width * info.height
  const memory = (navigator as Navigator & { deviceMemory?: number }).deviceMemory
  if ((pixels > 36e6 && typeof document !== 'undefined') || (memory && memory <= 4 && pixels > 36e6))
    throw Error('image_memory')
}

export async function decode(blob: Blob, info: ImageInfo) {
  checkMemory(info)
  const representative = await cover(blob, info).catch(() => undefined)
  if (representative) return representative
  try {
    const options = resize(info)
    const image = await createImageBitmap(blob, { imageOrientation: 'from-image', ...options })
    if (
      image.width !== (options.resizeWidth ?? info.width) ||
      image.height !== (options.resizeHeight ?? info.height)
    ) {
      image.close()
      throw Error('dimensions')
    }
    return image
  } catch (e) {
    if (info.mime !== 'image/heic') throw e
    return heic(blob, info)
  }
}
