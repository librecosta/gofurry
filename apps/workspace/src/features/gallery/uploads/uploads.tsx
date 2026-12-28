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

const messages = {
  en: {
    upload: 'Upload images',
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
  const destination = gallery.folder?.id ?? null
  const disabled =
    !queue || !gallery.loaded || !!(gallery.current && gallery.current !== root && !gallery.folder)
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
                {gallery.folder?.name ?? labels.root}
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
            initialFolder={review.folder}
            available={queue.storage?.available_bytes}
            onUpload={(files, folder) => queue.add(files, folder)}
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
  const failures = jobs.filter(job => job.state === 'failed').length
  const zh = locale === 'zh'
  const summary =
    (zh ? '上传任务' : 'Uploads') +
    ' · ' +
    done +
    '/' +
    jobs.length +
    (duplicates ? ' · ' + duplicates + (zh ? ' 重复' : ' duplicate') : '') +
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
        {jobs.some(job => !job.file) && (
          <Button variant="ghost" size="sm" onClick={() => queue.clearFinished()}>
            {zh ? '清除已结束' : 'Clear finished'}
          </Button>
        )}
      </header>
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
              const active = !!job.file && !['cancelled', 'failed'].includes(job.state)
              return (
                <ListItem
                  key={job.id}
                  title={job.name}
                  metadata={
                    <div className={tasks.status} data-failed={job.state === 'failed' || undefined}>
                      <span role="status">
                        {job.state === 'failed' ? error : text[job.state]}
                        {job.error?.startsWith('weekly_') &&
                          queue.storage?.next_reset &&
                          (zh ? ' · 下次刷新 ' : ' · Resets ') +
                            new Date(queue.storage.next_reset).toLocaleString(locale, {
                              dateStyle: 'medium',
                              timeStyle: 'short',
                            })}
                        {job.state === 'duplicate' ? ' ' + duplicate : ''}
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
                      {job.state === 'failed' && (
                        <Button size="sm" onClick={() => queue.retry(job)}>
                          {labels.retry}
                        </Button>
                      )}
                      {job.file && job.state !== 'confirming' && job.state !== 'cancelled' && (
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
