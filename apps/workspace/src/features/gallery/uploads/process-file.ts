import type { ImageInfo } from '@gofurry/browser/gallery-image'
import { prepare, review, type Prepared } from './image-processing'
// Review, replacement and upload share one decode slot.
let tail: Promise<unknown> = Promise.resolve()
export function processFile(file: File, signal: AbortSignal): Promise<Prepared>
export function processFile(file: File, signal: AbortSignal, info: ImageInfo): Promise<Blob>
export function processFile(file: File, signal: AbortSignal, info?: ImageInfo) {
  const job = tail.then(() => processOne(file, signal, info))
  // Never retain the most recent original via the chain's resolved value.
  tail = job.then(
    () => undefined,
    () => undefined,
  )
  return job
}
async function processOne(file: File, signal: AbortSignal, info?: ImageInfo) {
  const fallback = () => (info ? review(file, info) : prepare(file, signal))
  signal.throwIfAborted()
  if (typeof Worker === 'undefined' || typeof OffscreenCanvas === 'undefined') return fallback()
  const worker = new Worker(new URL('./image.worker.ts', import.meta.url), { type: 'module' })
  const stop = () => worker.terminate()
  let abort: () => void = stop
  try {
    const result = await new Promise<Prepared | Blob | undefined>((resolve, reject) => {
      abort = () => reject(signal.reason)
      signal.addEventListener('abort', abort, { once: true })
      worker.onmessage = ({ data }) => {
        if (data.fallback) resolve(undefined)
        else if (data.failed) reject(Error(data.failed))
        else resolve(data.result)
      }
      worker.onerror = () => reject(Error('worker'))
      worker.postMessage({ file, info })
    })
    return result ?? fallback()
  } finally {
    signal.removeEventListener('abort', abort)
    stop()
  }
}
