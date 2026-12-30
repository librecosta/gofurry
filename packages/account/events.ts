// Cross-document hints only. Never send account data, query state or credentials.
export function browserEvents(name: string, receive?: (hint: string | null) => void) {
  const key = 'gofurry.event.' + name
  let channel: BroadcastChannel | undefined
  try {
    if (typeof BroadcastChannel === 'function') channel = new BroadcastChannel(name)
  } catch { /* Storage events can still work in restricted contexts. */ }
  const storage = (event: StorageEvent) => {
    if (event.key === key && event.newValue !== null) receive?.(event.newValue || null)
  }
  if (channel) channel.onmessage = event => receive?.(event.data)
  else if (receive) window.addEventListener('storage', storage)
  return {
    post(hint: 'session' | 'ended' | 'store' | null = null) {
      if (channel) channel.postMessage(hint)
      else try {
        localStorage.setItem(key, hint ?? '')
        localStorage.removeItem(key)
      } catch { /* Recheck on foreground when storage is blocked. */ }
    },
    close() {
      channel?.close()
      window.removeEventListener('storage', storage)
    },
  }
}

export function announce(name: string) {
  const bus = browserEvents(name)
  bus.post()
  bus.close()
}
