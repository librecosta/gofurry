import { withRequestSignal } from '../request-signal'
import type { Profile } from './profile'
import type { AvatarFiles } from '../main/ui/avatar/image'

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

type Upload = { upload_id: string; upload_token: string; upload_url: string }
type Photo = Pick<Profile, 'avatar'>

export async function uploadAvatar(tag: string, files: AvatarFiles, signal: AbortSignal, reread: () => Promise<Self | undefined>) {
  const uploads = 'me/avatar/uploads'
  const { upload_id, upload_token, upload_url } = await write<Upload>(tag, uploads, 'POST', undefined, signal)
  const form = new FormData()
  for (const size of ['small', 'medium', 'large'] as const) form.append(size, files[size], size + '.webp')
  const { receipt } = await withRequestSignal([signal], 60_000, async uploadSignal => {
    const edge = await fetch(upload_url, {
      method: 'POST', credentials: 'omit', redirect: 'error', referrerPolicy: 'no-referrer',
      headers: { Authorization: 'Bearer ' + upload_token }, body: form, signal: uploadSignal,
    })
    if (!edge.ok) throw new Error('avatar_upload_failed')
    return edge.json()
  })
  if (!receipt || typeof receipt !== 'string') throw new Error('invalid_avatar_receipt')
  const confirm = () => write<Photo>(tag, uploads + '/' + upload_id + '/complete', 'POST', { receipt }, signal)
  try {
    return await confirm()
  } catch (error) {
    if (error instanceof AccountError && error.status < 500) throw error
    if (signal.aborted && document.hidden) throw error
    // A lost acknowledgement can follow a commit. Only retry the same receipt.
    const current = await reread()
    if (signal.aborted || !current?.authenticated || current.session_tag !== tag) throw error
    if (current.avatar?.small.endsWith('/' + upload_id + '/64.webp')) return { avatar: current.avatar }
    return confirm()
  }
}
