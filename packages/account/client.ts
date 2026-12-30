import { withRequestSignal } from './request-signal'
import type { Profile } from './profile'

export type Signed = Profile & { authenticated: true; session_tag: string; identity_account_url: string }
export type Self = Signed | { authenticated: false; closure_at?: string; session_tag?: string }

export class AccountError extends Error {
  constructor(readonly status: number, code: string) { super(code) }
}

// Local to this document. A late response can only invalidate its own session.
export const sessionFailures = new EventTarget()
export function checkSessionFailure(tag: string | null | undefined, status: number, code: string) {
  if (!tag) return
  if ((status === 401 && (code === 'session_inactive' || code === 'sign_in_required')) ||
      (status === 403 && code === 'account_unavailable') || (status === 409 && code === 'session_changed')) {
    sessionFailures.dispatchEvent(new Event(tag))
  }
}

export async function request<T>(path: string, init: RequestInit = {}): Promise<T> {
  return withRequestSignal([init.signal], 12_000, async signal => {
    const response = await fetch('/api/v1/' + path, {
      ...init, credentials: 'same-origin', cache: 'no-store', redirect: 'error', signal,
    })
    if (!response.ok) {
      const body = await response.json().catch(() => null)
      const code = body?.error?.message
      if (!signal.aborted && code) checkSessionFailure(new Headers(init.headers).get('X-GoFurry-Session'), response.status, code)
      throw new AccountError(response.status, code ?? 'account_unavailable')
    }
    return response.status === 204 ? undefined as T : response.json()
  })
}

export function write<T>(tag: string, path: string, method: 'POST' | 'PATCH' | 'DELETE', data?: object, signal?: AbortSignal) {
  return request<T>(path, {
    method, signal, headers: { 'X-GoFurry-Session': tag, ...(data && { 'Content-Type': 'application/json' }) },
    body: data && JSON.stringify(data),
  })
}
