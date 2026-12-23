import { useState } from 'react'

export function useCopy(value: string) {
  const [status, setStatus] = useState<'copied' | 'failed'>()
  const [busy, setBusy] = useState(false)
  async function copy() {
    if (busy) return
    setBusy(true)
    try {
      await navigator.clipboard.writeText(value)
      setStatus('copied')
    } catch {
      setStatus('failed')
    } finally {
      setBusy(false)
    }
  }
  return { copy, busy, status }
}
