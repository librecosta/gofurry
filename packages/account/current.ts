import { createContext, useCallback, useEffect, useRef, useState } from 'react'
import { browserEvents } from './events'
import { AccountError, request, sessionFailures, type Self, type Signed } from './client'
import type { AccountEntry, AccountState } from './profile'

// Main verifies the server's visibility decision on session boundaries.
export const sessionBoundary = 'gf-session-boundary'
const recheckMode = () => window.dispatchEvent(new Event(sessionBoundary))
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
  const subject = useRef<number | undefined>(undefined)
  const channel = useRef<ReturnType<typeof browserEvents> | null>(null)
  const pending = useRef<{ controller: AbortController; promise: Promise<Self | undefined> } | null>(null)
  const checked = useRef(0)

  const refresh = useCallback(() => {
    if (pending.current) return pending.current.promise
    const controller = new AbortController()
    const promise = request<Self>('me', { signal: controller.signal }).then(value => {
      if (controller.signal.aborted) return
      const before = subject.current
      const after = value.authenticated ? value.uid : undefined
      subject.current = after
      activeTag.current = value.session_tag
      if ((before !== undefined && before !== after) || (!value.authenticated && value.closure_at)) {
        recheckMode()
        if (before !== undefined) channel.current?.post(after ? 'session' : 'ended')
      }
      setSnapshot(before !== undefined && !value.authenticated && !value.closure_at ? 'expired' : value)
      return value
    }).catch((error): undefined => {
      if (controller.signal.aborted) return
      if (error instanceof AccountError && ['session_inactive', 'sign_in_required', 'account_unavailable'].includes(error.message)
        && (error.status === 401 || error.status === 403)) {
        activeTag.current = undefined
        if (subject.current !== undefined) channel.current?.post('ended')
        subject.current = undefined
        setSnapshot('expired')
        recheckMode()
      } else {
        const reason = !navigator.onLine ? 'offline'
          : error instanceof AccountError && error.message === 'authorization_unavailable' ? 'issuer' : 'error'
        activeTag.current = undefined
        setSnapshot(reason)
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
    const bus = browserEvents('gf-account', changed)
    channel.current = bus
    try {
      if (sessionStorage.getItem(returning)) {
        sessionStorage.removeItem(returning)
        bus.post('session')
      }
    } catch { /* Revalidate on foreground even without storage. */ }
    function visible() {
      if (!document.hidden && (typeof BroadcastChannel !== 'function' || Date.now() - checked.current >= 5000)) void refresh()
    }
    function invalidate() {
      checked.current = 0
      pending.current?.controller.abort()
      pending.current = null
      visible()
    }
    function changed(hint: string | null) {
      // Profile edits re-read in place. Never retain private forms across a login boundary.
      if (hint === 'session' || hint === 'ended') {
        activeTag.current = undefined
        subject.current = undefined
        setSnapshot('checking')
        recheckMode()
      }
      invalidate()
    }
    function restore(event: PageTransitionEvent) {
      if (event.persisted) {
        activeTag.current = undefined
        setSnapshot('checking')
        invalidate()
      }
    }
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

  // Bound retries if a downstream endpoint and /me temporarily disagree.
  const rejected = useRef<{ tag: string; at: number } | null>(null)
  const tag = self?.session_tag
  useEffect(() => {
    if (!tag) return
    function revalidate() {
      if (!tag || activeTag.current !== tag) return
      if (rejected.current?.tag === tag && Date.now() - rejected.current.at < 5000) return
      rejected.current = { tag, at: Date.now() }
      activeTag.current = undefined
      pending.current?.controller.abort()
      pending.current = null
      setSnapshot('checking')
      void refresh()
    }
    sessionFailures.addEventListener(tag, revalidate)
    return () => sessionFailures.removeEventListener(tag, revalidate)
  }, [tag, refresh])

  function commit(value: Self | Pick<Signed, 'avatar'>) {
    if (!self?.session_tag || self.session_tag !== activeTag.current) return false
    if ('authenticated' in value) activeTag.current = value.session_tag
    if ('authenticated' in value) subject.current = value.authenticated ? value.uid : undefined
    if (!activeTag.current) recheckMode()
    channel.current?.post(activeTag.current ? null : 'ended')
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
    session: self?.authenticated ? self.session_tag : undefined,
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
