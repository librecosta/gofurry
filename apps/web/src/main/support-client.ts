import { AccountError, request } from '@gofurry/account/client'
import type { Official } from '@gofurry/account/notifications'

export const categories = {
  bug: ['遇到问题', 'Report a problem'],
  suggestion: ['功能建议', 'Suggest a feature'],
  experience: ['使用体验', 'Share your experience'],
  correction: ['内容错误', 'Correct information'],
  other: ['其他反馈', 'Other feedback'],
}
export const states = {
  open: ['待处理', 'Open'],
  in_progress: ['处理中', 'In progress'],
  waiting: ['等待我的回复', 'Waiting for me'],
  resolved: ['已解决', 'Resolved'],
  closed: ['已关闭', 'Closed'],
  cancelled: ['已取消', 'Cancelled'],
}
export type Ticket = {
  id: string
  number: number
  title: string
  status: keyof typeof states
  category: keyof typeof categories
  updated: string
  created: string
  unread: boolean
}
export type Detail = Ticket & {
  revision: number
  page?: string
  publisher: Official
  more: boolean
  can_reopen: boolean
  history: Array<{
    id: string
    official: boolean
    action: string
    body: string | null
    at: string
    status: keyof typeof states
    previous: keyof typeof states | null
    files: { id: string; bytes: number; mime: string }[]
  }>
}
export type Page = { items: Ticket[]; more: boolean }
export type Auth = { session?: string; guest?: string }

const failures: Record<string, string[]> = {
  support_rate: ['操作过于频繁，请稍后再试。', 'Too many requests. Try again later.'],
  support_limited: [
    '当前无法提交普通反馈，你仍可以查看已有工单。',
    'Feedback is restricted. You can still view your tickets.',
  ],
  support_invalid: ['请检查标题、正文及相关页面地址。', 'Check the title, description and related page.'],
  support_active: [
    '你还有 5 条反馈正在处理中，可以在原工单中补充信息。',
    'Five tickets are still active. Add details to an existing ticket.',
  ],
  support_daily: ['今天的反馈已达到上限，请在 UTC 零点后再试。', 'Daily limit reached. Try after 00:00 UTC.'],
  support_upload_limit: ['今天的图片上传额度已用完。', 'Daily attachment limit reached.'],
  support_conflict: ['工单已变更，请刷新后再试。', 'This ticket changed. Refresh before trying again.'],
  support_missing: [
    '未找到工单，请核对账户或私密查询码。',
    'Ticket not found. Check your account or private code.',
  ],
  support_duplicate: [
    '近期已提交过相同内容，请查看原工单。',
    'Already submitted. Check your existing ticket.',
  ],
  support_attachment: [
    '请重新选择静态 JPEG、PNG 或 WebP 图片。每条消息最多 5 张，单张不超过 10 MiB、2400 万像素，合计不超过 25 MiB。',
    'Choose up to 5 static JPEG, PNG or WebP images. Maximum 10 MiB and 24 MP each, 25 MiB total.',
  ],
  session_changed: ['登录状态已变化，请刷新页面。', 'Session changed. Refresh this page.'],
}
export function explain(error: unknown, lang: number) {
  return (
    (error instanceof Error && failures[error.message]?.[lang]) ||
    (lang ? 'Could not complete the request. Try again.' : '操作未完成，请重试。')
  )
}
export function credential() {
  const bytes = crypto.getRandomValues(new Uint8Array(32))
  return btoa(String.fromCharCode(...bytes))
    .replaceAll('/', '_')
    .replaceAll('+', '-')
    .replace(/=+$/, '')
}
export const privateKey = (id: string) => 'gf-support:' + id
export function remember(id: string, code: string) {
  try {
    sessionStorage.setItem(privateKey(id), code)
  } catch {
    /* The receipt also shows the private code. */
  }
}
export function ask<T>({ session, guest }: Auth, body: object, signal?: AbortSignal) {
  const file = body instanceof File
  return request<T>(file ? 'support/files' : 'support', {
    method: 'POST',
    signal,
    referrerPolicy: 'no-referrer',
    headers: {
      ...(guest ? { 'X-GoFurry-Guest': guest } : { 'X-GoFurry-Session': session ?? '' }),
      'Content-Type': file ? 'application/octet-stream' : 'application/json',
    },
    body: file ? body : JSON.stringify(body),
  })
}
export function checkFiles(files: File[]) {
  if (
    files.length > 5 ||
    files.some((f) => !f.size || f.size > 10 * 1024 ** 2) ||
    files.reduce((n, f) => n + f.size, 0) > 25 * 1024 ** 2
  )
    throw new AccountError(400, 'support_attachment')
}
export function fromPage() {
  const from = new URLSearchParams(location.search).get('from')
  if (!from) return ''
  try {
    const u = new URL(from, location.origin)
    if (u.origin === location.origin && /^\/(?!\/|api(?:\/|$))/i.test(u.pathname)) return u.pathname
  } catch {
    /* Ignore invalid external entry points. */
  }
  return ''
}
