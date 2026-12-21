import { createContext, useCallback, useEffect, useRef, useState } from 'react'
import { AccountError, request, type Self, type Signed } from './client'
import type { AccountEntry, AccountState } from './profile'

const returning = 'gf-login-return'

export function signIn(verify = false) {
  const { pathname, search, hash } = window.location
  const query = new URLSearchParams({ return_to: pathname + search + hash })
  if (verify) query.set('reauthenticate', '1')
  try { sessionStorage.setItem(returning, '1') } catch { /* Storage is optional. */ }
  window.location.assign('/api/v1/auth/login?' + query)
}

type Snapshot = Self | 'checking' | 'expired' | 'error' | 'offline' | 'issuer'

function display(self: Snapshot): AccountState {
  if (self === 'offline' || self === 'issuer') return { kind: 'error', reason: self }
  if (typeof self === 'string') return { kind: self }
  if (self.authenticated) return { kind: 'signed', profile: self }
  return self.closure_at ? { kind: 'recover', closureAt: self.closure_at } : { kind: 'guest' }
}

// One foreground reader per application shell. No server-side profile or background renewal.
export function useCurrentAccount(onAccount: () => void) {
  const [snapshot, setSnapshot] = useState<Snapshot>('checking')
  const state = display(snapshot)
  const self = typeof snapshot === 'string' ? undefined : snapshot
  // Invalidate late async completions as soon as the session changes.
  const activeTag = useRef<string | undefined>(undefined)
  const channel = useRef<BroadcastChannel | null>(null)
  const pending = useRef<{ controller: AbortController; promise: Promise<Self | undefined> } | null>(null)
  const checked = useRef(0)

  const refresh = useCallback(() => {
    if (pending.current) return pending.current.promise
    const controller = new AbortController()
    const signal = AbortSignal.any([controller.signal, AbortSignal.timeout(12_000)])
    const promise = request<Self>('me', { signal }).then(value => {
      if (controller.signal.aborted) return
      activeTag.current = value.session_tag
      setSnapshot(previous => typeof previous !== 'string' && previous.session_tag && !value.session_tag
        ? 'expired' : value)
      return value
    }).catch((error): undefined => {
      if (controller.signal.aborted) return
      if (error instanceof AccountError && ['session_inactive', 'sign_in_required', 'account_unavailable'].includes(error.message)
        && (error.status === 401 || error.status === 403)) {
        activeTag.current = undefined
        setSnapshot('expired')
      } else {
        const reason = !navigator.onLine ? 'offline'
          : error instanceof AccountError && error.message === 'authorization_unavailable' ? 'issuer' : 'error'
        setSnapshot(previous => typeof previous !== 'string' && previous.session_tag ? previous : reason)
      }
    }).finally(() => {
      if (pending.current?.controller !== controller) return
      pending.current = null
      checked.current = Date.now()
    })
    pending.current = { controller, promise }
    return promise
  }, [])

  useEffect(() => {
    const bus = typeof BroadcastChannel === 'function' ? new BroadcastChannel('gf-account') : null
    channel.current = bus
    try {
      if (sessionStorage.getItem(returning)) {
        sessionStorage.removeItem(returning)
        bus?.postMessage('session')
      }
    } catch { /* Revalidate on foreground even without storage. */ }
    function visible() {
      if (!document.hidden && Date.now() - checked.current >= 5000) void refresh()
    }
    function invalidate() {
      checked.current = 0
      pending.current?.controller.abort()
      pending.current = null
      visible()
    }
    function changed(event: MessageEvent) {
      // A different login or explicit logout invalidates open forms, even in hidden tabs.
      if (event.data === 'session') {
        activeTag.current = undefined
        setSnapshot('checking')
      }
      invalidate()
    }
    function restore(event: PageTransitionEvent) { if (event.persisted) invalidate() }
    bus?.addEventListener('message', changed)
    window.addEventListener('pageshow', restore)
    window.addEventListener('online', invalidate)
    document.addEventListener('visibilitychange', visible)
    // React may immediately dispose a development mount. Start only its surviving read.
    let mounted = true
    queueMicrotask(() => { if (mounted) visible() })
    return () => {
      mounted = false
      bus?.close()
      channel.current = null
      window.removeEventListener('pageshow', restore)
      window.removeEventListener('online', invalidate)
      document.removeEventListener('visibilitychange', visible)
      pending.current?.controller.abort()
      pending.current = null
    }
  }, [refresh])

  function commit(value: Self | Pick<Signed, 'avatar'>) {
    if (!self?.session_tag || self.session_tag !== activeTag.current) return false
    if ('authenticated' in value) activeTag.current = value.session_tag
    channel.current?.postMessage(activeTag.current ? null : 'session')
    pending.current?.controller.abort()
    pending.current = null
    checked.current = Date.now()
    setSnapshot(previous => {
      if (typeof previous === 'string' || previous.session_tag !== self.session_tag) return previous
      if ('authenticated' in value) return value
      return previous.authenticated ? { ...previous, avatar: value.avatar } : previous
    })
    return true
  }
  const entry: AccountEntry = {
    profile: state.kind === 'signed' ? state.profile : null,
    checking: state.kind === 'checking',
    retry: state.kind === 'error',
    onSignIn: () => {
      if (state.kind === 'error') void refresh()
      else if (state.kind === 'recover') onAccount()
      else signIn()
    },
    recovery: state.kind === 'recover',
    onAccount,
  }
  return { entry, state, self, refresh, commit }
}

export const CurrentAccount = createContext<ReturnType<typeof useCurrentAccount> | null>(null)
