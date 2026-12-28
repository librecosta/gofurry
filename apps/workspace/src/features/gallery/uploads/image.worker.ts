import type { ImageInfo } from '@gofurry/browser/gallery-image'
import { prepare, review } from './image-processing'
self.onmessage = async ({ data }: MessageEvent<{ file: File; info?: ImageInfo }>) => {
  if (
    typeof OffscreenCanvas === 'undefined' ||
    typeof createImageBitmap === 'undefined' ||
    !OffscreenCanvas.prototype.convertToBlob
  ) {
    self.postMessage({ fallback: true })
    return
  }
  try {
    self.postMessage({ result: data.info ? await review(data.file, data.info) : await prepare(data.file) })
  } catch (e) {
    self.postMessage({
      fallback: e instanceof Error && e.message === 'canvas',
      failed: e instanceof Error ? e.message : 'invalid_image',
    })
  }
}
