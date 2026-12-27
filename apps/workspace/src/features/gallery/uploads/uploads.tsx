import { useEffect, useLayoutEffect, useRef, useState, type DragEvent } from 'react'
import { UploadSimpleIcon } from '@phosphor-icons/react/dist/csr/UploadSimple'
import { root, type GalleryState } from '../folders/folders'
import { galleryText } from '../folders/gallery-text'
import type { Locale } from '../../../i18n/preferences'
import { UploadQueue } from './upload-queue'
import { Button } from '../../../ui/actions/Actions'
import styles from '../Gallery.module.scss'
import { accepts, externalFiles, UploadReviewDialog } from './UploadReviewDialog'
import './uploads.scss'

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

// Internal moves stay on pointer events. The OS may hide MIME types until drop.
function imageDrag(event: DragEvent) {
  return (
    externalFiles(event) &&
    Array.from(event.dataTransfer.items).some(
      item => item.kind === 'file' && (!item.type || accepts.split(',').includes(item.type)),
    )
  )
}

export function useUploadEntry(gallery: GalleryState, locale: Locale, queue?: UploadQueue) {
  const text = messages[locale],
    labels = galleryText[locale]
  const input = useRef<HTMLInputElement>(null)
  const target = useRef<string | null | undefined>(undefined)
  const [review, setReview] = useState<{ files: File[]; folder: string | null }>()
  const [over, setOver] = useState(false)
  const entered = useRef<EventTarget | null>(null)
  const destination = gallery.folder?.id ?? null
  const disabled =
    !queue || !gallery.loaded || !!(gallery.current && gallery.current !== root && !gallery.folder)
  useEffect(() => {
    const clear = () => {
      entered.current = null
      setOver(false)
    }
    const escape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') clear()
    }
    function outside(event: globalThis.DragEvent) {
      if (event.dataTransfer?.types.includes('Files')) event.preventDefault()
      if (event.type === 'drop') clear()
    }
    window.addEventListener('keydown', escape)
    window.addEventListener('dragover', outside)
    window.addEventListener('drop', outside)
    window.addEventListener('dragend', clear)
    window.addEventListener('blur', clear)
    return () => {
      window.removeEventListener('keydown', escape)
      window.removeEventListener('dragover', outside)
      window.removeEventListener('drop', outside)
      window.removeEventListener('dragend', clear)
      window.removeEventListener('blur', clear)
    }
  }, [])
  function hover(e: DragEvent) {
    if (!e.dataTransfer.types.includes('Files') && !e.dataTransfer.types.includes('text/uri-list')) return
    e.preventDefault()
    entered.current = e.target
    const accepted = !disabled && !review && imageDrag(e)
    e.dataTransfer.dropEffect = accepted ? 'copy' : 'none'
    setOver(accepted)
  }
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
    handlers: {
      onDragEnter: hover,
      onDragOver: hover,
      onDragLeave(e: DragEvent) {
        // Entering a child fires its dragenter before the previous target's dragleave.
        if (
          e.target !== entered.current ||
          (e.relatedTarget instanceof Node && e.currentTarget.contains(e.relatedTarget))
        )
          return
        entered.current = null
        setOver(false)
      },
      onDrop(e: DragEvent) {
        if (!e.dataTransfer.types.includes('Files') && !e.dataTransfer.types.includes('text/uri-list')) return
        e.preventDefault()
        setOver(false)
        if (!disabled && !review && imageDrag(e) && e.dataTransfer.files.length)
          setReview({ files: Array.from(e.dataTransfer.files), folder: destination })
      },
    },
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
        {over && (
          <div className={styles.drop} role="status">
            <UploadSimpleIcon aria-hidden="true" />
            <strong>{text.drop}</strong>
            <span>
              {text.to} {locale === 'zh' ? '「' : '“'}
              {gallery.folder?.name ?? labels.root}
              {locale === 'zh' ? '」' : '”'}
            </span>
          </div>
        )}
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
  if (!queue.jobs.length) return null
  return (
    <section className="uploads" aria-label={text.upload}>
      <ul>
        {queue.jobs.map(job => {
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
                          .map(f => f.name)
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
    </section>
  )
}
