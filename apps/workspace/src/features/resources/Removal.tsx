import { useEffect, useRef, useState } from 'react'
import { AccountError } from '@gofurry/account/client'
import type { Locale } from '../../i18n/preferences'
import { Button } from '../../ui/actions/Actions'
import { ConfirmDialog } from '../../ui/floating/Dialog'
import { useToast } from '../../ui/feedback/Toast'
import { bytes } from '../gallery/uploads/bytes'
import { change, type Action, type Effect, type Selection } from './resources'

type Props = {
  childrenNames?: string[]
  onRefresh?: () => void
  tag: string
  locale: Locale
  action: Extract<Action, 'trash' | 'destroy' | 'empty' | 'purge'>
  targets: Selection
  expected?: Record<string, string>
  name?: string
  close: () => void
  refresh: (undo: boolean) => void
}
export function Removal({
  childrenNames,
  onRefresh,
  tag,
  locale,
  action,
  targets,
  expected,
  name,
  close,
  refresh,
}: Props) {
  const zh = locale === 'zh',
    soft = action === 'trash',
    toast = useToast()
  const [effect, set] = useState<Effect>(),
    [busy, lock] = useState(false),
    [error, fail] = useState('')
  const active = useRef(false)
  const label = soft
    ? zh
      ? '删除'
      : 'Delete'
    : action === 'empty'
      ? zh
        ? '清空回收站'
        : 'Empty trash'
      : zh
        ? '永久删除'
        : 'Delete permanently'
  const message = (e: unknown) =>
    e instanceof AccountError && e.message === 'gallery_changed'
      ? zh
        ? '内容已更改，请刷新后重试。'
        : 'The gallery changed. Refresh and try again.'
      : zh
        ? '操作失败，请重试。'
        : 'Operation failed. Try again.'
  const bind = { expected_updated_at: expected }
  async function submit(row: Effect) {
    if (active.current) return
    active.current = true
    lock(true)
    try {
      const result = await change(tag, action, targets, { snapshot: row.snapshot, ...bind })
      close()
      refresh(false)
      toast.show({
        tone: 'success',
        message: soft
          ? zh
            ? '已移至回收站，30 天后永久删除。'
            : 'Moved to trash. Permanently deleted in 30 days.'
          : zh
            ? '已永久删除。'
            : 'Deleted permanently.',
        action: soft
          ? {
              label: zh ? '撤销' : 'Undo',
              onClick: id => {
                toast.dismiss(id)
                void change(tag, 'restore', targets, { trash_id: result.trash_id })
                  .then(() => refresh(true))
                  .catch(e => toast.show({ tone: 'error', message: message(e) }))
              },
            }
          : undefined,
      })
    } catch (e) {
      active.current = false
      lock(false)
      fail(message(e))
    }
  }
  useEffect(() => {
    const op = new AbortController()
    void change(tag, action, targets, { preview: true, ...bind }, op.signal)
      .then(row => {
        if (op.signal.aborted) return
        set(row)
        if (soft && !row.protected && !row.folders && row.image_count === 1) void submit(row)
      })
      .catch(e => {
        if (!op.signal.aborted) fail(message(e))
      })
    return () => op.abort()
  }, [])
  if (!error && soft && !targets.folder_ids?.length && targets.image_ids?.length === 1 && !effect?.protected)
    return null
  const folderCount = effect ? effect.folders - (name && targets.folder_ids?.length === 1 ? 1 : 0) : 0
  const summary = effect
    ? [
        effect.folders
          ? name && targets.folder_ids?.length === 1
            ? zh
              ? folderCount + ' 个子文件夹'
              : folderCount + ' subfolders'
            : zh
              ? folderCount + ' 个文件夹'
              : folderCount + ' folders'
          : '',
        zh ? effect.image_count + ' 张图片' : effect.image_count + ' images',
        bytes(effect.bytes, locale),
      ]
        .filter(Boolean)
        .join(' · ')
    : ''
  return (
    <ConfirmDialog
      open
      danger
      disablePointerDismissal
      onOpenChange={next => {
        if (!next && !busy) close()
      }}
      title={label + (name ? ' · ' + name : '')}
      confirmLabel={!effect && error ? (zh ? '返回' : 'Back') : label}
      cancelLabel={zh ? '取消' : 'Cancel'}
      pending={busy || (!effect && !error)}
      onConfirm={() => (effect ? void submit(effect) : close())}
      error={error}
      description={
        soft
          ? zh
            ? '移至回收站，30 天内可以恢复。'
            : 'Move to trash. Restore within 30 days.'
          : zh
            ? '永久删除后无法恢复。'
            : 'This cannot be undone.'
      }
    >
      {error && onRefresh && <Button onClick={onRefresh}>{zh ? '刷新图库' : 'Refresh gallery'}</Button>}
      {!!childrenNames?.length && (
        <ul>
          {childrenNames.map((name, n) => (
            <li key={n}>{name}</li>
          ))}
        </ul>
      )}
      {summary && <p>{summary}</p>}
      {!!effect?.protected && (
        <p>
          {zh
            ? '包含 ' + effect.protected + ' 张优先保留的图片。'
            : 'Includes protected images (' + effect.protected + ').'}
          {soft && (zh ? '同样在 30 天后永久删除。' : ' These also expire after 30 days.')}
        </p>
      )}
    </ConfirmDialog>
  )
}
