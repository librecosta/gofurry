import { albumID } from '../../../app/routes/paths'
import { useAlbums } from '../../collections/Collections'
import { trashPath, settingsPaths } from '../../../app/routes/paths'
import { follow } from '../../../app/routes/navigation'
import { request, write } from '@gofurry/account/client'
import { Dialog } from '../../../ui/floating/Dialog'
import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { UploadSimpleIcon } from '@phosphor-icons/react/dist/csr/UploadSimple'
import { root, type GalleryState } from '../folders/folders'
import { galleryText } from '../folders/gallery-text'
import type { Locale } from '../../../i18n/preferences'
import { UploadQueue } from './upload-queue'
import { Button } from '../../../ui/actions/Actions'
import styles from '../Gallery.module.scss'
import { accepts, useFileDrop } from './fileDrop'
import { UploadReviewDialog } from './UploadReviewDialog'
import { CaretDownIcon } from '@phosphor-icons/react/dist/csr/CaretDown'
import { CaretRightIcon } from '@phosphor-icons/react/dist/csr/CaretRight'
import { List, ListItem } from '../../../ui/display/List'
import { ProgressBar } from '../../../ui/feedback/Progress'
import tasks from './UploadReview.module.scss'

export const messages = {
  en: {
    upload: 'Upload images',
    unchanged: 'No changes',
    privacy_unsupported: 'This file cannot be cleaned safely in the selected mode. Nothing was uploaded.',
    original_failed: 'Could not read the original',
    gallery_changed: 'The original changed. Refresh before replacing it.',
    protected_limit: 'Not enough protected storage. Protection was kept.',
    image_memory: 'This device cannot safely process this image',
    heic_unavailable: 'HEIC decoding is unavailable for this file',
    drop: 'Drop images here',
    to: 'Upload to',
    queued: 'Queued',
    processing: 'Processing image',
    authorizing: 'Reserving storage',
    uploading: 'Uploading',
    confirming: 'Confirming',
    completed: 'Uploaded',
    failed: 'Upload failed',
    cancelled: 'Cancelled',
    duplicate: 'Already in',
    storage_limit: 'Not enough storage',
    upload_rejected: 'Image rejected. Check the file and retry.',
    weekly_bytes_limit: 'Not enough weekly upload volume',
    weekly_files_limit: 'Weekly file limit reached',
    invalid_image: 'Unsupported, damaged or oversized image',
    invalid_image_metadata: 'Check image details and file name',
    gallery_upload_unavailable: 'Uploads unavailable',
    upload_in_progress: 'Already uploading',
    upload_rate_limit: 'Too many uploads. Try again later.',
    upload_inactive: 'Upload expired or cancelled',
    folder_not_found: 'Folder no longer exists',
  },
  zh: {
    upload: '上传图片',
    unchanged: '内容未变化',
    privacy_unsupported: '此文件不支持所选清理方式，未上传原件。',
    original_failed: '原图读取失败',
    gallery_changed: '原图已更改，请刷新后重新选择。',
    protected_limit: '优先保留额度不足，原有保护仍生效。',
    image_memory: '当前设备无法安全处理此图',
    heic_unavailable: '此文件不支持 HEIC 解码',
    drop: '拖放图片到此处',
    to: '上传至',
    queued: '排队中',
    processing: '正在处理图片',
    authorizing: '正在预留容量',
    uploading: '正在上传',
    confirming: '正在确认',
    completed: '已上传',
    failed: '上传失败',
    cancelled: '已取消',
    duplicate: '图片已存在于',
    storage_limit: '剩余容量不足',
    upload_rejected: '图片未通过上传校验，请检查文件后重试。',
    weekly_bytes_limit: '本周上传容量不足',
    weekly_files_limit: '本周上传文件数已达上限',
    invalid_image: '图片格式不支持、文件损坏或超出限制',
    invalid_image_metadata: '请检查图片信息和文件名',
    gallery_upload_unavailable: '上传暂不可用',
    upload_in_progress: '该图片正在上传',
    upload_rate_limit: '上传过于频繁，请稍后重试',
    upload_inactive: '上传已过期或取消',
    folder_not_found: '文件夹已不存在',
  },
}

export function useUploads({ tag, sessionChanged }: Pick<GalleryState, 'tag' | 'sessionChanged'>) {
  const [queue, setQueue] = useState<UploadQueue>()
  const [, render] = useState(0)
  useLayoutEffect(() => {
    if (!tag) return
    const q = new UploadQueue(tag, () => render(v => v + 1), sessionChanged)
    setQueue(q)
    let mounted = true
    queueMicrotask(() => {
      if (mounted) void q.refresh()
    })
    return () => {
      mounted = false
      q.stop()
    }
  }, [tag])
  return queue
}

export function useUploadEntry(gallery: GalleryState, locale: Locale, queue?: UploadQueue) {
  const text = messages[locale],
    labels = galleryText[locale]
  const input = useRef<HTMLInputElement>(null)
  const target = useRef<string | null | undefined>(undefined)
  const [review, setReview] = useState<{ files: File[]; folder: string | null }>()
  const { album, uid } = useAlbums()
  const storageKey = 'gf.album-upload.' + uid
  let last: string | null = null
  try {
    last = localStorage.getItem(storageKey)
  } catch {}
  const destination = album
    ? last && gallery.tree.byId.has(last)
      ? last
      : null
    : (gallery.folder?.id ?? null)
  const disabled =
    (!!albumID() && !album) ||
    !queue ||
    !gallery.loaded ||
    !!(gallery.current && gallery.current !== root && !gallery.folder)
  const { over, handlers } = useFileDrop(
    !review,
    files => setReview({ files, folder: destination }),
    disabled,
  )
  return {
    button: (
      <Button
        icon={<UploadSimpleIcon />}
        variant="primary"
        disabled={disabled}
        onClick={() => {
          target.current = destination
          input.current?.click()
        }}
      >
        {text.upload}
      </Button>
    ),
    handlers,
    portal: (
      <>
        <input
          hidden
          ref={input}
          type="file"
          multiple
          accept={accepts}
          onChange={e => {
            const files = Array.from(e.target.files ?? [])
            if (files.length)
              setReview({ files, folder: target.current === undefined ? destination : target.current })
            target.current = undefined
            e.target.value = ''
          }}
        />
        <div className={styles.drop} data-active={over || undefined}>
          {over && (
            <div role="status">
              <UploadSimpleIcon aria-hidden="true" />
              <strong>{text.drop}</strong>
              <span>
                {text.to} {locale === 'zh' ? '「' : '“'}
                {album?.name ?? gallery.folder?.name ?? labels.root}
                {locale === 'zh' ? '」' : '”'}
              </span>
            </div>
          )}
        </div>
        {review && queue && (
          <UploadReviewDialog
            locale={locale}
            tree={gallery.tree}
            initialFiles={review.files}
            album={album?.name}
            createFolder={async (name, parent_id) => {
              const f = await write<{ id: string }>(gallery.tag!, 'gallery/folders', 'POST', {
                name,
                parent_id,
              })
              await gallery.load()
              return f.id
            }}
            initialFolder={review.folder}
            available={queue.storage?.available_bytes}
            onUpload={(files, folder, privacy) => {
              if (album)
                try {
                  localStorage.setItem(storageKey, folder ?? '')
                } catch {}
              queue.add(files, folder, privacy, undefined, undefined, { album: album?.id })
            }}
            onClose={() => setReview(undefined)}
          />
        )}
      </>
    ),
  }
}

export function Uploads({
  queue,
  gallery,
  locale,
}: {
  queue: UploadQueue
  gallery: GalleryState
  locale: Locale
}) {
  const text = messages[locale],
    labels = galleryText[locale]
  const [existing, view] = useState<string>()
  const [failedMove, moveError] = useState(false)
  const [collapsed, collapse] = useState(false)
  const panel = useRef<HTMLElement>(null)
  const jobs = queue.jobs
  const lastJob = jobs[jobs.length - 1]?.id
  useLayoutEffect(() => {
    if (lastJob === undefined) return
    collapse(false)
    panel.current?.scrollIntoView({ block: 'nearest' })
  }, [lastJob])
  if (!jobs.length) return null
  const done = jobs.filter(job => job.state === 'completed').length
  const duplicates = jobs.filter(job => job.state === 'duplicate').length
  const skipped = jobs.filter(job => job.state === 'unchanged').length
  const failures = jobs.filter(job => job.state === 'failed').length
  const zh = locale === 'zh'
  const summary =
    (zh ? '上传任务' : 'Uploads') +
    ' · ' +
    done +
    '/' +
    jobs.length +
    (duplicates ? ' · ' + duplicates + (zh ? ' 重复' : ' duplicate') : '') +
    (skipped ? ' · ' + skipped + (zh ? ' 未变化' : ' unchanged') : '') +
    (failures ? ' · ' + failures + (zh ? ' 失败' : ' failed') : '')
  return (
    <section ref={panel} data-upload-tasks="" className={tasks.tasks} aria-label={text.upload}>
      <header>
        <Button
          size="sm"
          variant="ghost"
          aria-expanded={!collapsed}
          icon={collapsed ? <CaretRightIcon /> : <CaretDownIcon />}
          onClick={() => collapse(!collapsed)}
        >
          {summary}
        </Button>
        {jobs.some(job => job.cleaning && job.state === 'queued') && (
          <Button
            variant="ghost"
            size="sm"
            onClick={() => {
              for (const j of jobs) if (j.cleaning && j.state === 'queued') void queue.cancel(j)
            }}
          >
            {zh ? '取消剩余清理' : 'Cancel remaining'}
          </Button>
        )}
        {jobs.some(job => !job.file && !job.cleaning) && (
          <Button variant="ghost" size="sm" onClick={() => queue.clearFinished()}>
            {zh ? '清除已结束' : 'Clear finished'}
          </Button>
        )}
      </header>
      {existing && gallery.tag && (
        <DuplicatePreview
          key={existing}
          id={existing}
          tag={gallery.tag}
          zh={zh}
          close={() => view(undefined)}
        />
      )}
      {failedMove && (
        <span role="alert">{zh ? '移动失败，请刷新后重试。' : 'Move failed. Refresh and try again.'}</span>
      )}
      {!collapsed && (
        <div className={tasks.jobs}>
          <List aria-label={summary}>
            {jobs.map(job => {
              const error =
                job.error && Object.hasOwn(text, job.error)
                  ? text[job.error as keyof typeof text]
                  : text.failed
              const duplicate = job.folder
                ? gallery.tree
                    .ancestors(job.folder)
                    .map(f => f.name)
                    .join(' / ') || labels.folder_not_found
                : labels.root
              const uploading = job.state === 'uploading'
              const active = (!!job.file || job.cleaning) && !['cancelled', 'failed'].includes(job.state)
              return (
                <ListItem
                  key={job.id}
                  title={job.name}
                  metadata={
                    <div className={tasks.status} data-failed={job.state === 'failed' || undefined}>
                      <span role="status">
                        {job.state === 'failed' ? error : text[job.state]}
                        {job.albumFailed &&
                          (zh ? ' · 图片在图库中，加入相册失败' : ' · Saved in library, album unavailable')}
                        {job.error?.startsWith('weekly_') &&
                          queue.storage?.next_reset &&
                          (zh ? ' · 下次刷新 ' : ' · Resets ') +
                            new Date(queue.storage.next_reset).toLocaleString(locale, {
                              dateStyle: 'medium',
                              timeStyle: 'short',
                            })}
                        {job.state === 'duplicate'
                          ? job.location === 'trash'
                            ? zh
                              ? '回收站'
                              : ' trash'
                            : job.location === 'pending'
                              ? zh
                                ? '待清理区'
                                : ' pending removal'
                              : ' ' + duplicate
                          : ''}
                        {uploading ? ' ' + job.progress + '%' : ''}
                      </span>
                      {active && (
                        <ProgressBar
                          size="sm"
                          aria-label={text[job.state] + ' ' + job.name}
                          {...(uploading ? { value: job.progress } : { indeterminate: true as const })}
                        />
                      )}
                    </div>
                  }
                  trailing={
                    <>
                      {job.existing &&
                        (job.location === 'trash' || job.location === 'pending' ? (
                          <a
                            href={job.location === 'trash' ? trashPath : settingsPaths.data}
                            onClick={follow}
                          >
                            {job.location === 'trash'
                              ? zh
                                ? '查看回收站'
                                : 'Open trash'
                              : zh
                                ? '查看待清理资源'
                                : 'View pending removal'}
                          </a>
                        ) : (
                          <>
                            <Button size="sm" variant="ghost" onClick={() => view(job.existing)}>
                              {zh ? '查看图片' : 'View image'}
                            </Button>
                            <Button
                              size="sm"
                              variant="ghost"
                              onClick={() => gallery.navigate(job.folder ?? root)}
                            >
                              {zh ? '打开所在文件夹' : 'Open folder'}
                            </Button>
                            {!job.destination?.album && job.folder !== (gallery.folder?.id ?? null) && (
                              <Button
                                size="sm"
                                variant="ghost"
                                onClick={() => {
                                  moveError(false)
                                  void queue
                                    .moveDuplicate(job, gallery.folder?.id ?? null)
                                    .catch(() => moveError(true))
                                }}
                              >
                                {zh ? '移到当前目录' : 'Move here'}
                              </Button>
                            )}
                          </>
                        ))}
                      {job.state === 'failed' && (
                        <Button size="sm" onClick={() => queue.retry(job)}>
                          {labels.retry}
                        </Button>
                      )}
                      {(job.file || job.cleaning) &&
                        job.state !== 'confirming' &&
                        job.state !== 'cancelled' && (
                          <Button size="sm" variant="ghost" onClick={() => queue.cancel(job)}>
                            {labels.cancel}
                          </Button>
                        )}
                    </>
                  }
                />
              )
            })}
          </List>
        </div>
      )}
    </section>
  )
}

function DuplicatePreview({
  id,
  tag,
  zh,
  close,
}: {
  id: string
  tag: string
  zh: boolean
  close: () => void
}) {
  const [src, set] = useState<string>()
  useEffect(() => {
    const op = new AbortController()
    void request<{ url: string }>('gallery/images/' + id + '/access?variant=preview', {
      headers: { 'X-GoFurry-Session': tag },
      signal: op.signal,
    })
      .then(r => set(r.url))
      .catch(() => set(''))
    return () => op.abort()
  }, [id, tag])
  return (
    <Dialog
      open
      title={zh ? '已有图片' : 'Existing image'}
      closeLabel={zh ? '关闭' : 'Close'}
      onOpenChange={next => {
        if (!next) close()
      }}
    >
      {src ? (
        <img
          src={src}
          alt={zh ? '已有图片' : 'Existing image'}
          style={{ width: '100%', maxHeight: '60vh', objectFit: 'contain' }}
          onError={() => set('')}
        />
      ) : src === '' ? (
        zh ? (
          '无法预览'
        ) : (
          'Preview unavailable'
        )
      ) : (
        '…'
      )}
    </Dialog>
  )
}
