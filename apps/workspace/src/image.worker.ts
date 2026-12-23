import { prepare } from './image-processing'
self.onmessage = async ({ data }: MessageEvent<File>) => {
  if (
    typeof OffscreenCanvas === 'undefined' ||
    typeof createImageBitmap === 'undefined' ||
    !OffscreenCanvas.prototype.convertToBlob
  ) {
    self.postMessage({ fallback: true })
    return
  }
  try {
    self.postMessage({ result: await prepare(data) })
  } catch (e) {
    self.postMessage({ fallback: e instanceof Error && e.message === 'canvas', failed: true })
  }
}
