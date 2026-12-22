import { withRequestSignal } from './request-signal'
import type { Profile } from './profile'

export type Signed = Profile & { authenticated: true; session_tag: string; identity_account_url: string }
export type Self = Signed | { authenticated: false; closure_at?: string; session_tag?: string }

export class AccountError extends Error {
  constructor(readonly status: number, code: string) { super(code) }
}

export async function request<T>(path: string, init: RequestInit = {}): Promise<T> {
  return withRequestSignal([init.signal], 12_000, async signal => {
    const response = await fetch('/api/v1/' + path, {
      ...init, credentials: 'same-origin', cache: 'no-store', redirect: 'error', signal,
    })
    if (!response.ok) {
      const body = await response.json().catch(() => null)
      throw new AccountError(response.status, body?.error?.message ?? 'account_unavailable')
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
