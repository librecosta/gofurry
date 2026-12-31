import { useEffect, useRef, useState } from 'react'
import { request, write, AccountError } from '../../account/client'
import { useProfileRefresh, visibilityChanged } from '../community/visibility'
import { useCommunity } from '../community/client'
import type { Cover, Framing, Size } from './framing'
import { dimensions } from '../ui/avatar/image'
import { errors } from '../ui/avatar/copy'
import { withRequestSignal } from '../../request-signal'
import type { Locale } from '../../locale-path'

export type Presentation = {
  bio_hidden?: boolean
  website_hidden?: boolean
  restricted_cover?: string
  website: string | null
  bio: string | null
  joined: string
  cover: Cover | null
  revision: number
}

export function useDetails() {
  const { session, t } = useCommunity()
  const [version, set] = useState(0)
  const [result, update] = useState<{ session: string; data?: Presentation; failed?: boolean }>()
  const reload = () => set((v) => v + 1)
  useProfileRefresh(reload)
  const saving = useRef<AbortController | null>(null)
  useEffect(() => () => saving.current?.abort(), [session])
  useEffect(() => {
    if (!session) return
    const controller = new AbortController()
    request<Presentation>('me/profile', {
      headers: { 'X-GoFurry-Session': session },
      signal: controller.signal,
    }).then(
      (data) => {
        if (!controller.signal.aborted) update({ session, data })
      },
      () => {
        if (!controller.signal.aborted) update({ session, failed: true })
      },
    )
    return () => controller.abort()
  }, [version, session])
  const data = result?.session === session ? result?.data : undefined
  const [busy, wait] = useState(false)
  const [error, fail] = useState('')
  async function save(run: (tag: string, signal: AbortSignal) => Promise<Presentation>) {
    if (!session || saving.current) return false
    const controller = new AbortController()
    saving.current = controller
    wait(true)
    fail('')
    try {
      const data = await run(session, controller.signal)
      if (controller.signal.aborted) return false
      update({ session, data })
      visibilityChanged()
      return true
    } catch (e) {
      if (controller.signal.aborted) return false
      const status = e instanceof AccountError ? e.status : 0
      fail(
        status === 400
          ? t('请检查个人资料格式。', 'Check the profile format.')
          : status === 409
            ? t('封面已在其他位置更新，请重新载入。', 'Cover changed elsewhere. Reload to continue.')
            : status === 429
              ? t('操作过于频繁，请稍后再试。', 'Upload limit reached. Try later.')
              : status === 403
                ? t('当前无法修改资料。', 'Profile editing is restricted.')
                : status === 422
                  ? t('图片处理失败，请尝试其他图片。', 'Image processing failed. Try another image.')
                  : t('资料更新失败，请重试。', 'Could not update profile. Try again.'),
      )
      if (status === 409) reload()
      return false
    } finally {
      saving.current = null
      wait(false)
    }
  }
  return {
    data,
    failed: result?.session === session && result?.failed,
    busy,
    error,
    clear: () => fail(''),
    reload,
    save,
  }
}

export function bioText(value: string) {
  const text = value.replace(/\r\n?/g, '\n').replace(/^\p{White_Space}+|\p{White_Space}+$/gu, '')
  const count = Array.from(text).length
  const invalid =
    /[\u0000-\u0009\u000b-\u001f\u007f-\u009f\u00ad\u061c\u200b\u200e\u200f\u2028-\u202e\u2060-\u206f\ufeff]|(^|[\p{White_Space}\u200c\u200d])[\u200c\u200d]|[\u200c\u200d]($|\p{White_Space})/u.test(
      text,
    )
  return { text, count, invalid, lines: text.split('\n').length }
}

export class PreparationError extends Error {}
export type DraftImage = Size & { blob: Blob }
export async function prepare(file: File, locale: Locale): Promise<DraftImage> {
  const zh = locale === 'zh'
  const m = errors[locale]
  if (file.size > 25 << 20)
    throw new PreparationError(zh ? '图片不能超过 25 MiB。' : 'Choose an image up to 25 MiB.')
  const [w, h] = dimensions(new DataView(await file.arrayBuffer()))
  if (w * h > 24000000 || !w || !h)
    throw new PreparationError(
      zh ? '图片尺寸不符合要求，最多 2400 万像素。' : 'Choose an image up to 24 megapixels.',
    )
  const source = await createImageBitmap(file)
  const canvas = document.createElement('canvas')
  try {
    if (!((w === source.width && h === source.height) || (w === source.height && h === source.width)))
      throw new PreparationError(m.corrupt)
    const scale = Math.min(1, 2560 / Math.max(w, h), Math.sqrt(4194304 / (w * h)))
    const width = (canvas.width = Math.max(1, Math.floor(source.width * scale)))
    const height = (canvas.height = Math.max(1, Math.floor(source.height * scale)))
    const ctx = canvas.getContext('2d', { alpha: false })!
    ctx.fillStyle = '#ffffff'
    ctx.fillRect(0, 0, width, height)
    ctx.imageSmoothingQuality = 'high'
    ctx.drawImage(source, 0, 0, width, height)
    const blob = await new Promise<Blob | null>((done) => canvas.toBlob(done, 'image/webp', 0.92))
    if (!blob || blob.type !== 'image/webp') throw new PreparationError(m.encode)
    if (blob.size > 6 << 20) throw new PreparationError(m.limit)
    return { width, height, blob }
  } finally {
    source.close()
    canvas.width = canvas.height = 0
  }
}

type Grant = { upload_id: string; upload_url: string; upload_token: string }
export async function saveCover(
  session: string,
  signal: AbortSignal,
  current: Presentation,
  framing: Framing,
  image?: DraftImage,
) {
  const revision = current.revision
  if (!image)
    return write<Presentation>(
      session,
      'me/cover',
      'PATCH',
      { revision, asset: current.cover?.asset, framing },
      signal,
    )
  const grant = await write<Grant>(session, 'me/cover/uploads', 'POST', { revision }, signal)
  const response = await withRequestSignal([signal], 60_000, (uploadSignal) =>
    fetch(grant.upload_url, {
      method: 'POST',
      body: image.blob,
      credentials: 'omit',
      redirect: 'error',
      referrerPolicy: 'no-referrer',
      headers: { Authorization: 'Bearer ' + grant.upload_token },
      signal: uploadSignal,
    }),
  )
  if (!response.ok) throw new AccountError(response.status, 'cover_failed')
  const { receipt, width, height } = await response.json()
  if (!receipt || width !== image.width || height !== image.height) throw Error()
  const complete = () =>
    write<Presentation>(
      session,
      'me/cover/uploads/' + grant.upload_id + '/complete',
      'POST',
      { revision, receipt, width, height, framing },
      signal,
    )
  try {
    return await complete()
  } catch (e) {
    if (signal.aborted || (e instanceof AccountError && e.status < 500)) throw e
    return complete()
  }
}
