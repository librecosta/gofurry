import { prepare, type Prepared } from './image-processing'
export async function processFile(file: File, signal: AbortSignal) {
  if (typeof Worker === 'undefined' || typeof OffscreenCanvas === 'undefined') return prepare(file, signal)
  const worker = new Worker(new URL('./image.worker.ts', import.meta.url), { type: 'module' })
  const stop = () => worker.terminate()
  let abort: () => void = stop
  try {
    const result = await new Promise<Prepared | undefined>((resolve, reject) => {
      abort = () => reject(signal.reason)
      signal.addEventListener('abort', abort, { once: true })
      worker.onmessage = ({ data }) => {
        if (data.fallback) resolve(undefined)
        else if (data.failed) reject(Error('invalid_image'))
        else resolve(data.result)
      }
      worker.onerror = () => reject(Error('worker'))
      worker.postMessage(file)
    })
    return result ?? prepare(file, signal)
  } finally {
    signal.removeEventListener('abort', abort)
    stop()
  }
}
