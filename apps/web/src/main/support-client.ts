import { inspect } from '@gofurry/browser/gallery-image'
import { AccountError, request } from '@gofurry/account/client'
import type { Official } from '@gofurry/account/notifications'

export const categories = {
  bug: ['遇到问题', 'Report a problem'],
  suggestion: ['功能建议', 'Suggest a feature'],
  experience: ['使用体验', 'Share your experience'],
  correction: ['内容错误', 'Correct information'],
  other: ['其他反馈', 'Other feedback'],
}
export const reportReasons = {
  child_safety: ['涉及未成年人性剥削', 'Child sexual exploitation'],
  intimate: ['非自愿私密影像或严重隐私侵害', 'Non-consensual imagery or severe privacy abuse'],
  danger: ['违法或严重危险内容', 'Illegal or dangerous content'],
  rights: ['版权或其他权利侵害', 'Copyright or other rights'],
  spam: ['垃圾内容、欺诈或推广', 'Spam, fraud or promotion'],
  other: ['其他问题', 'Other issue'],
}
export function ticketLabel(t: Ticket, i: number) {
  if (t.kind === 'submission') return i ? 'Submission' : '投稿'
  if (t.kind === 'service_appeal') return i ? 'Service appeal' : '服务申诉'
  if (t.kind === 'profile_report') return i ? 'Profile report' : '用户举报'
  if (t.kind === 'review') return i ? 'Review report' : '评测举报'
  if (t.kind === 'appeal') return i ? 'Appeal' : '申诉'
  if (t.kind === 'report')
    return (
      (i ? 'Report · ' : '举报 · ') +
      (t.category === 'rating'
        ? i
          ? 'Historical rating dispute'
          : '历史分级争议'
        : (reportReasons[t.category as keyof typeof reportReasons]?.[i] ?? t.category))
    )
  return categories[t.category as keyof typeof categories]?.[i] ?? t.category
}
export const states = {
  open: ['待处理', 'Open'],
  in_progress: ['处理中', 'In progress'],
  waiting: ['等待我的回复', 'Waiting for me'],
  resolved: ['已解决', 'Resolved'],
  closed: ['已关闭', 'Closed'],
  cancelled: ['已取消', 'Cancelled'],
}
export type Outcome = 'pending' | 'accepted' | 'rejected' | 'duplicate' | 'withdrawn' | 'revoked'
export type Ticket = {
  outcome?: Outcome
  id: string
  number: number
  title: string
  status: keyof typeof states
  kind: string
  category: string
  target?: string
  updated: string
  created: string
  unread: boolean
}
export type Detail = Ticket & {
  submission?: {
    identifier?: string
    site_name?: string
    site?: string
    game?: string
    rating?: string
    correction?: string
    reference?: string
    credit: boolean
    outcome: Outcome
  }
  revision: number
  page?: string
  publisher: Official
  more: boolean
  history: Array<{
    id: string
    official: boolean
    action: string
    body: string | null
    at: string
    status: keyof typeof states
    files: { id: string; bytes: number; mime: string; expired?: boolean }[]
  }>
}
export type Page = { items: Ticket[]; total: number }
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
  support_daily: ['今天此类提交已达上限，请在 UTC 零点后再试。', 'Daily limit reached. Try after 00:00 UTC.'],
  support_upload_limit: [
    '已达到每日 10 张或现存 30 MiB 的附件上限。',
    'Attachment limit reached (10 daily or 30 MiB retained).',
  ],
  support_conflict: ['工单已变更，请刷新后再试。', 'This ticket changed. Refresh before trying again.'],
  support_missing: [
    '未找到工单，请核对账户或私密查询码。',
    'Ticket not found. Check your account or private code.',
  ],
  support_duplicate: [
    '近期已提交过相同内容，请查看原工单。',
    'Already submitted. Check your existing ticket.',
  ],
  support_attachment: ['图片处理失败，请重新选择。', 'Could not process this image. Choose another.'],
  attachment_count: ['最多添加 3 张图片。', 'Add up to 3 images.'],
  attachment_format: ['此图片格式暂不支持。', 'Unsupported image format.'],
  attachment_size: ['图片过大，请尝试裁剪后上传。', 'Image too large. Try cropping it.'],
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
// Some browsers embed an ICC profile even when encoding an sRGB canvas.
// Keep only the static frame and its optional alpha channel for TicketImage.
async function screenshotFile(blob: Blob) {
  const bytes = new Uint8Array(await blob.arrayBuffer())
  const view = new DataView(bytes.buffer)
  let end = 12
  for (let offset = 12; offset < bytes.length;) {
    const tag = String.fromCharCode(...bytes.subarray(offset, offset + 4))
    const length = view.getUint32(offset + 4, true)
    const next = offset + 8 + length + (length & 1)
    if (next > bytes.length) throw Error()
    if (tag === 'VP8X') bytes[offset + 8] &= 16
    if (['VP8X', 'ALPH', 'VP8 ', 'VP8L'].includes(tag)) {
      bytes.copyWithin(end, offset, next)
      end += next - offset
    }
    offset = next
  }
  view.setUint32(4, end - 8, true)
  return new File([bytes.subarray(0, end)], 'screenshot.webp', { type: 'image/webp' })
}

export async function screenshot(file: File) {
  if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type))
    throw new AccountError(400, 'attachment_format')
  if (file.size > 25 * 1024 ** 2) throw new AccountError(400, 'attachment_size')
  let bitmap: ImageBitmap | undefined
  const canvas = document.createElement('canvas')
  try {
    const info = await inspect(file.stream(), file.size)
    if (info.animation || info.mime !== file.type) throw new AccountError(400, 'attachment_format')
    if (info.width * info.height > 24000000) throw new AccountError(400, 'attachment_size')
    bitmap = await createImageBitmap(file)
    const scale = Math.min(1, 4096 / Math.max(bitmap.width, bitmap.height))
    for (const factor of [1, 0.8, 0.6, 0.45, 0.3]) {
      canvas.width = Math.max(1, Math.round(bitmap.width * scale * factor))
      canvas.height = Math.max(1, Math.round(bitmap.height * scale * factor))
      const ctx = canvas.getContext('2d')!
      ctx.imageSmoothingQuality = 'high'
      ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height)
      for (const quality of [0.94, 0.86, 0.76, 0.65]) {
        const out = await new Promise<Blob | null>(resolve => canvas.toBlob(resolve, 'image/webp', quality))
        if (out?.type !== 'image/webp') throw Error()
        if (out.size <= 1024 ** 2) return await screenshotFile(out)
      }
    }
    throw new AccountError(400, 'attachment_size')
  } catch (e) {
    if (e instanceof AccountError) throw e
    throw new AccountError(400, 'support_attachment')
  } finally {
    bitmap?.close()
    canvas.width = canvas.height = 0
  }
}
