export function abortReason(signal: AbortSignal) {
  return signal.reason === undefined ? new DOMException('Aborted', 'AbortError') : signal.reason
}

export function throwIfAborted(signal: AbortSignal) {
  if (signal.aborted) throw abortReason(signal)
}

// Keep cancellation active until the operation (including response decoding) settles.
// Own the timer so successful requests can release it immediately.
export async function withRequestSignal<T>(
  sources: readonly (AbortSignal | null | undefined)[],
  timeout: number | undefined,
  run: (signal: AbortSignal) => Promise<T>,
): Promise<T> {
  const controller = new AbortController()
  let timer: ReturnType<typeof setTimeout> | undefined
  let reason: unknown
  function dispose() {
    if (timer !== undefined) clearTimeout(timer)
    for (const source of sources) source?.removeEventListener('abort', onAbort)
  }
  function cancel(cause: unknown) {
    if (controller.signal.aborted) return
    reason = cause
    dispose()
    controller.abort(cause)
  }
  function onAbort(this: AbortSignal) { cancel(abortReason(this)) }

  for (const source of sources) if (source) throwIfAborted(source)
  for (const source of sources) source?.addEventListener('abort', onAbort)
  if (timeout !== undefined) timer = setTimeout(() => cancel(new DOMException('Timed out', 'TimeoutError')), timeout)
  try {
    const result = await run(controller.signal)
    if (controller.signal.aborted) throw reason
    return result
  } catch (error) {
    // Older fetch implementations always reject with AbortError, even on timeout.
    if (controller.signal.aborted && error instanceof DOMException && error.name === 'AbortError') throw reason
    throw error
  } finally {
    if (!controller.signal.aborted) dispose()
  }
}
