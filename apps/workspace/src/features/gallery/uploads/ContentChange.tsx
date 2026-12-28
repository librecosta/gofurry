import { useState, useLayoutEffect, useRef } from 'react'
import { Dialog } from '../../../ui/floating/Dialog'
import { Button } from '../../../ui/actions/Actions'
import { SignedImage } from '../images/signed-image'
import type { Picture, CollectionProps } from '../images/images'
import { useGalleryPreferences } from '../../../i18n/galleryPreferences'
import { bytes, remaining } from './bytes'
import { type Privacy, cleanFile } from './privacy'
import { PrivacyField } from './PrivacyField'
import { processFile } from './process-file'
import type { Prepared } from './image-processing'
import { accepts } from './fileDrop'
import { messages } from './uploads'
import styles from './UploadReview.module.scss'

type Candidate = { file: File; assets: Prepared; url: string }
export function ContentChange({
  rows,
  clean,
  close,
  ...props
}: CollectionProps & { rows: Picture[]; clean: boolean; close: () => void }) {
  const { collection, locale } = props,
    zh = locale === 'zh',
    image = rows[0],
    queue = collection.queue
  const defaults = useGalleryPreferences()
  const [privacy, setPrivacy] = useState<Privacy>(clean ? 'location' : defaults.privacy)
  const [file, choose] = useState<File>(),
    [candidate, show] = useState<Candidate>(),
    [error, fail] = useState('')
  const input = useRef<HTMLInputElement>(null)
  const title = clean ? (zh ? '清理元数据' : 'Clean metadata') : zh ? '替换原图' : 'Replace original'
  useLayoutEffect(() => {
    show(undefined)
    fail('')
    if (!file) return
    const op = new AbortController()
    let url = ''
    void (async () => {
      const safe = await cleanFile(file, privacy, op.signal)
      const assets = await processFile(safe, op.signal)
      if (op.signal.aborted) return
      url = URL.createObjectURL(assets.thumbnail.blob)
      show({ file: safe, assets, url })
    })().catch(e => {
      if (!op.signal.aborted)
        fail(messages[locale][e.message as keyof typeof messages.en] ?? messages[locale].invalid_image)
    })
    return () => {
      op.abort()
      if (url) URL.revokeObjectURL(url)
    }
  }, [file, privacy, locale])
  const next = candidate?.assets.original.meta
  const delta = (next?.bytes ?? 0) - image.bytes
  const total = clean ? rows.reduce((s, r) => s + r.bytes, 0) : next?.bytes
  const space = queue?.storage
  const submitted = useRef(false)
  function submit() {
    if (!queue || submitted.current || (!clean && !candidate)) return
    submitted.current = true
    if (clean) queue.clean(rows, privacy)
    else if (candidate) queue.add([candidate.file], null, 'keep', image, candidate.assets)
    else return
    close()
  }
  return (
    <Dialog
      open
      title={title}
      closeLabel={zh ? '关闭' : 'Close'}
      onOpenChange={visible => {
        if (!visible) close()
      }}
      footer={
        <>
          <Button variant="ghost" onClick={close}>
            {zh ? '取消' : 'Cancel'}
          </Button>
          <Button variant="primary" disabled={!queue || (!clean && !candidate)} onClick={submit}>
            {clean ? (zh ? '清理' : 'Clean') : zh ? '替换' : 'Replace'}
          </Button>
        </>
      }
    >
      <div className={styles.review}>
        {clean ? (
          <span>
            {zh
              ? '清理将更新已保存的原图，移除的信息无法恢复。'
              : 'Cleaning updates stored originals. Removed information cannot be recovered.'}
          </span>
        ) : (
          <>
            <div className={styles.compare}>
              <div>
                <div>
                  <SignedImage {...props} image={image} use="thumbnail" eager decorative />
                </div>
                {zh ? '当前' : 'Current'} · {image.mime.slice(6).toUpperCase()} · {image.width} ×{' '}
                {image.height} · {bytes(image.bytes, locale)}
              </div>
              <div>
                <div>{candidate && <img alt="" src={candidate.url} />}</div>
                {next ? (
                  <>
                    {zh ? '新原图' : 'New'} · {next.mime.slice(6).toUpperCase()} · {next.width} ×{' '}
                    {next.height} · {bytes(next.bytes, locale)}
                  </>
                ) : file && !error ? (
                  '…'
                ) : null}
              </div>
            </div>
            <input
              type="file"
              hidden
              ref={input}
              accept={accepts}
              onChange={e => {
                choose(e.target.files?.[0])
                e.target.value = ''
              }}
            />
            <Button onClick={() => input.current?.click()}>
              {zh ? '选择新原图' : 'Choose new original'}
            </Button>
            {next && (
              <span>
                {zh ? '存储变化' : 'Storage change'} {delta > 0 ? '+' : delta < 0 ? '−' : ''}
                {bytes(Math.abs(delta), locale)}{' '}
                {image.protected &&
                  (zh ? ' · 同步核算优先保留额度' : ' · Also checked against protected storage')}
              </span>
            )}
          </>
        )}
        <PrivacyField locale={locale} value={privacy} onChange={setPrivacy} clean={clean} />
        {privacy === 'clear' && (
          <span>{zh ? '包括作者、署名和版权字段。' : 'Includes author, credit and copyright fields.'}</span>
        )}
        {total !== undefined && (
          <div className={styles.summary}>
            {zh ? '预计本周上传' : 'Estimated weekly upload'} · {bytes(total, locale)} · {rows.length}{' '}
            {zh ? '个文件' : rows.length === 1 ? 'file' : 'files'}
            {space && Number.isFinite(space.weekly_bytes) && (
              <span>
                {zh ? '本周剩余' : 'Remaining this week'} ·{' '}
                {bytes(remaining(space.weekly_bytes, space.uploaded_bytes, space.pending_bytes), locale)} ·{' '}
                {remaining(space.weekly_files, space.uploaded_files, space.pending_files)}
              </span>
            )}
          </div>
        )}
        {error && <span role="alert">{error}</span>}
      </div>
    </Dialog>
  )
}
