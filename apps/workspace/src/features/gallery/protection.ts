import { useEffect, useRef, useState } from 'react'
import { AccountError, write } from '@gofurry/account/client'
import { useToast } from '../../ui/feedback/Toast'
import type { Locale } from '../../i18n/preferences'

export const retention = {
  zh: {
    label: '优先保留',
    remove: '取消优先保留',
    only: '仅显示优先保留的图片',
    folder: '优先保留目录中的图片',
    unfolder: '取消目录中图片的优先保留',
    warning: '包含优先保留的图片。删除后无法恢复。',
    limit: '优先保留空间不足，本次未更改任何图片。请在数据管理中查看已保护容量。',
    failed: '未能更改优先保留状态，请刷新后重试。',
    result: (count: number, on: boolean) =>
      count ? (on ? '已优先保留 ' : '已取消优先保留 ') + count + ' 张图片' : '没有需要更改的图片',
  },
  en: {
    label: 'Protect',
    remove: 'Remove protection',
    only: 'Show protected images only',
    folder: 'Protect images in this folder',
    unfolder: 'Unprotect images in this folder',
    warning: 'Includes protected images. This deletion is permanent.',
    limit: 'Not enough protected storage. No images changed. Check Data management for protected usage.',
    failed: 'Could not update protection. Refresh and try again.',
    result: (count: number, on: boolean) =>
      count
        ? (on ? 'Protected ' : 'Removed protection from ') + count + (count === 1 ? ' image' : ' images')
        : 'No images needed updating',
  },
}

export function useProtection(
  tag: string | undefined,
  locale: Locale,
  sessionChanged: (e: unknown) => boolean,
) {
  const toast = useToast()
  const running = useRef<AbortController | null>(null)
  const [revision, bump] = useState(0)
  useEffect(() => () => running.current?.abort(), [])
  async function protect(
    enabled: boolean,
    image_ids: string[],
    folder_ids: string[] = [],
    expected_updated_at?: Record<string, string>,
  ) {
    if (!tag || running.current) return
    const op = new AbortController()
    running.current = op
    const text = retention[locale]
    try {
      const { changed, updated_at } = await write<{ changed: number; updated_at: string }>(
        tag,
        'gallery/images/protection',
        'POST',
        { protected: enabled, image_ids, folder_ids, expected_updated_at },
        op.signal,
      )
      if (op.signal.aborted) return
      if (folder_ids.length) bump(n => n + 1)
      toast.show({ message: text.result(changed, enabled), tone: 'success' })
      return { changed, updated_at }
    } catch (error) {
      if (!op.signal.aborted && !sessionChanged(error)) {
        if (error instanceof AccountError && ['gallery_changed', 'image_not_found'].includes(error.message))
          bump(n => n + 1)
        toast.show({
          message:
            error instanceof AccountError && error.message === 'protected_limit' ? text.limit : text.failed,
          tone: 'error',
        })
      }
    } finally {
      running.current = null
    }
  }
  return { protect, protectionRevision: revision }
}
