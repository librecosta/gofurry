import { useLayoutEffect, useRef, useState } from 'react'
import { UploadSimpleIcon } from '@phosphor-icons/react/dist/csr/UploadSimple'
import type { GalleryState } from '../folders/folders'
import { galleryText } from '../folders/gallery-text'
import type { Locale } from '../../../i18n/preferences'
import { UploadQueue } from './upload-queue'
import { bytes } from './bytes'
import { accepts, externalFiles, UploadReviewDialog } from './UploadReviewDialog'
import './uploads.scss'

const messages = {
  en: {
    upload: 'Upload images',
    drop: 'Drop images here',
    used: 'used',
    reserved: 'reserved',
    available: 'available',
    refresh: 'Refresh storage',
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
    used: '已用',
    reserved: '预留',
    available: '可用',
    refresh: '刷新容量',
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
    const q = new UploadQueue(tag, () => render((v) => v + 1), sessionChanged)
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
  const input = useRef<HTMLInputElement>(null)
  const target = useRef<string | null | undefined>(undefined)
  const [review, setReview] = useState<{ files: File[]; folder: string | null }>()
  const [over, setOver] = useState(false)
  const storage = queue.storage
  const destination = gallery.folder?.id ?? null
  const disabled = !gallery.loaded || !!(gallery.current && gallery.current !== 'root' && !gallery.folder)
  return (
    <section className="uploads" aria-label={text.upload}>
      <div
        className="drop"
        data-over={over}
        onDragOver={(e) => {
          e.preventDefault()
          setOver(externalFiles(e))
        }}
        onDragLeave={() => setOver(false)}
        onDrop={(e) => {
          e.preventDefault()
          setOver(false)
          if (!disabled && externalFiles(e) && e.dataTransfer.files.length)
            setReview({ files: Array.from(e.dataTransfer.files), folder: destination })
        }}
      >
        <input
          hidden
          ref={input}
          type="file"
          multiple
          accept={accepts}
          onChange={(e) => {
            const files = Array.from(e.target.files ?? [])
            if (files.length)
              setReview({ files, folder: target.current === undefined ? destination : target.current })
            target.current = undefined
            e.target.value = ''
          }}
        />
        <button
          disabled={disabled}
          onClick={() => {
            target.current = destination
            input.current?.click()
          }}
        >
          <UploadSimpleIcon />
          {text.upload}
        </button>
        <span>
          {text.drop} · <bdi>{gallery.folder?.name ?? labels.root}</bdi>
        </span>
        <div className="space">
          {storage ? (
            <>
              {bytes(storage.used_bytes, locale)} / {bytes(storage.limit_bytes, locale)} {text.used} ·{' '}
              {storage.reserved_bytes > 0 && (
                <>
                  {bytes(storage.reserved_bytes, locale)} {text.reserved} ·{' '}
                </>
              )}
              {bytes(storage.available_bytes, locale)} {text.available}
            </>
          ) : (
            <button onClick={() => queue.refresh()}>{text.refresh}</button>
          )}
        </div>
      </div>
      {review && (
        <UploadReviewDialog
          locale={locale}
          tree={gallery.tree}
          initialFiles={review.files}
          initialFolder={review.folder}
          available={storage?.available_bytes}
          onUpload={(files, folder) => queue.add(files, folder)}
          onClose={() => setReview(undefined)}
        />
      )}
      {queue.jobs.length > 0 && (
        <ul>
          {queue.jobs.map((job) => {
            const error =
              job.error && Object.prototype.hasOwnProperty.call(text, job.error)
                ? text[job.error as keyof typeof text]
                : text.failed
            return (
              <li key={job.id}>
                <bdi title={job.name}>{job.name}</bdi>
                <span role="status" data-error={job.state === 'failed'}>
                  {job.state === 'failed' ? error : text[job.state]}
                  {job.state === 'duplicate' && (
                    <bdi>
                      {' '}
                      {job.folder
                        ? gallery.tree
                            .ancestors(job.folder)
                            .map((f) => f.name)
                            .join(' / ') || labels.folder_not_found
                        : labels.root}
                    </bdi>
                  )}
                  {job.state === 'uploading' && (
                    <>
                      {' '}
                      {job.progress}% <progress aria-label={text.uploading} value={job.progress} max={100} />
                    </>
                  )}
                </span>
                {job.state === 'failed' && <button onClick={() => queue.retry(job)}>{labels.retry}</button>}
                {job.file && job.state !== 'confirming' && job.state !== 'cancelled' && (
                  <button onClick={() => queue.cancel(job)}>{labels.cancel}</button>
                )}
              </li>
            )
          })}
        </ul>
      )}
    </section>
  )
}
