import { TextField } from '../../../ui/fields/TextField'
import { PrivacyField } from './PrivacyField'
import type { Privacy } from './privacy'
import { useGalleryPreferences } from '../../../i18n/galleryPreferences'
import { useEffect, useRef, useState } from 'react'
import { Dialog } from '../../../ui/floating/Dialog'
import { List, ListItem } from '../../../ui/display/List'
import { InlineNotice } from '../../../ui/feedback/InlineNotice'
import { FileImageIcon } from '@phosphor-icons/react/dist/csr/FileImage'
import { PlusIcon } from '@phosphor-icons/react/dist/csr/Plus'
import { XIcon } from '@phosphor-icons/react/dist/csr/X'
import { accepts, useFileDrop } from './fileDrop'
import { check, type Entry } from './review-files'
import { Button, IconButton } from '../../../ui/actions/Actions'
import { FolderPicker } from '../folders/FolderPicker'
import { root, type FolderTree } from '../folders/folders'
import { copy as appText, type Locale } from '../../../i18n/preferences'
import { galleryText } from '../folders/gallery-text'
import { bytes } from './bytes'
import styles from './UploadReview.module.scss'

const copy = {
  en: {
    title: 'Upload images',
    add: 'Add images',
    upload: 'Upload',
    remove: 'Remove',
    clear: 'Remove all',
    count: 'Files',
    total: 'Original size',
    available: 'Available',
    destination: 'Destination',
    drop: 'Drop more images here',
    release: 'Release to add images',
    empty: 'No images selected',
    checking: 'Checking…',
    unsupported: 'Unsupported format or animation',
    damaged: 'Damaged or invalid image',
    dimensions: 'Image dimensions exceed the limit',
    zero: 'Empty file',
    large: 'File exceeds 95 MiB',
    image_memory: 'This device cannot safely decode this image',
    heic_unavailable: 'Unsupported HEIC encoding or dimensions',
    failed: 'Could not read this file',
    duplicate: 'Already in this list',
    quota: 'Originals exceed available storage. The server checks duplicates and remaining space.',
  },
  zh: {
    title: '上传图片',
    add: '继续添加',
    upload: '上传',
    remove: '移除',
    clear: '移除全部',
    count: '文件数',
    total: '原图合计',
    available: '可用容量',
    destination: '上传至',
    drop: '可继续拖入图片',
    release: '松开以继续添加',
    empty: '尚未选择图片',
    checking: '正在检查…',
    unsupported: '不支持此格式或动态图',
    damaged: '图片损坏或无效',
    dimensions: '图片尺寸超出限制',
    zero: '文件为空',
    large: '文件超过 95 MiB',
    image_memory: '此设备无法安全解码这张大图',
    heic_unavailable: '不支持此 HEIC 编码或尺寸',
    failed: '无法读取此文件',
    duplicate: '已在列表中',
    quota: '原图合计超过可用容量，实际去重与容量由服务器确认。',
  },
}

type Props = {
  album?: string
  createFolder?: (name: string, parent: string | null) => Promise<string>
  locale: Locale
  tree: FolderTree
  initialFolder: string | null
  initialFiles: File[]
  available?: number
  onClose: () => void
  onUpload: (files: File[], destination: string | null, privacy: Privacy) => void
}

function Thumbnail({ blob }: { blob: Blob }) {
  const image = useRef<HTMLImageElement>(null)
  useEffect(() => {
    const url = URL.createObjectURL(blob)
    image.current!.src = url
    return () => URL.revokeObjectURL(url)
  }, [blob])
  return <img ref={image} alt="" draggable={false} />
}

export function UploadReviewDialog({
  album,
  createFolder,
  locale,
  tree,
  initialFolder,
  initialFiles,
  available,
  onClose,
  onUpload,
}: Props) {
  const text = copy[locale],
    labels = galleryText[locale]
  const [privacy, setPrivacy] = useState<Privacy>(useGalleryPreferences().privacy)
  const next = useRef(initialFiles.length)
  const [entries, setEntries] = useState<Entry[]>(() => initialFiles.map((file, id) => ({ file, id })))
  const { over, handlers } = useFileDrop(true, append)
  const [newName, rename] = useState(''),
    [creating, create] = useState(false),
    [createError, problem] = useState(false)
  const [target, setTarget] = useState(initialFolder ?? root)
  const input = useRef<HTMLInputElement>(null)
  const submitted = useRef(false)
  const pending = entries.find(row => !row.error && !row.preview)
  const ready = entries.filter(row => row.preview)
  const total = entries.reduce((n, row) => n + row.file.size, 0)
  const shortage = available !== undefined && ready.reduce((n, row) => n + row.file.size, 0) > available
  const valid = target === root || tree.byId.has(target)
  useEffect(() => {
    if (!pending) return
    const controller = new AbortController()
    void check(pending, entries, controller.signal).then(result => {
      if (controller.signal.aborted) return
      setEntries(rows =>
        rows.map(row => {
          if (row !== pending) return row
          if (result.duplicateOf !== undefined && !rows.some(r => r.id === result.duplicateOf))
            return { ...row }
          return result
        }),
      )
    })
    return () => controller.abort()
  }, [pending])

  function append(files: File[] | FileList | null) {
    const more = Array.from(files ?? [], file => ({ file, id: next.current++ }))
    setEntries(rows => [...rows, ...more])
  }
  function remove(id: number) {
    setEntries(rows =>
      rows
        .filter(row => row.id !== id)
        .map(row => (row.duplicateOf === id ? { file: row.file, id: row.id } : row)),
    )
  }
  function submit() {
    if (submitted.current || pending || !ready.length || !valid) return
    submitted.current = true
    onUpload(
      ready.map(row => row.file),
      target === root ? null : target,
      privacy,
    )
    onClose()
  }
  return (
    <Dialog
      open
      size="lg"
      title={text.title + ' · ' + entries.length}
      closeLabel={appText[locale].close}
      disablePointerDismissal={entries.length > 0}
      onOpenChange={open => {
        if (!open) onClose()
      }}
      dropHandlers={handlers}
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            {labels.cancel}
          </Button>
          <Button
            variant="primary"
            disabled={creating || !!pending || !ready.length || !valid}
            onClick={submit}
          >
            {text.upload} ({ready.length})
          </Button>
        </>
      }
    >
      <div className={styles.review}>
        <FolderPicker
          label={text.destination}
          tree={tree}
          value={target}
          locale={locale}
          onChange={setTarget}
        />
        {album && (
          <>
            <strong>
              {locale === 'zh' ? '加入相册 · ' : 'Album · '}
              {album}
            </strong>
            <div>
              <TextField
                label={locale === 'zh' ? '新建子文件夹' : 'New subfolder'}
                value={newName}
                onChange={e => rename(e.target.value)}
              />
              <Button
                size="sm"
                disabled={!newName.trim() || !valid || creating}
                onClick={async () => {
                  create(true)
                  problem(false)
                  try {
                    setTarget(await createFolder!(newName.trim(), target === root ? null : target))
                    rename('')
                  } catch {
                    problem(true)
                  } finally {
                    create(false)
                  }
                }}
              >
                {locale === 'zh' ? '新建' : 'Create'}
              </Button>
              {createError && (
                <span role="alert">{locale === 'zh' ? '无法创建文件夹' : 'Could not create folder'}</span>
              )}
            </div>
          </>
        )}
        <PrivacyField locale={locale} value={privacy} onChange={setPrivacy} />
        {privacy !== 'keep' &&
          ready.some(row => ['image/avif', 'image/heic', 'image/bmp'].includes(row.mime ?? '')) && (
            <InlineNotice tone="warning">
              {locale === 'zh'
                ? 'AVIF、HEIC 和 BMP 暂不支持清理。这些文件不会上传，其他文件继续处理。'
                : 'AVIF, HEIC and BMP cannot be cleaned. These files will be skipped. Other files will continue.'}
            </InlineNotice>
          )}
        {privacy === 'clear' && (
          <span>
            {locale === 'zh' ? '包括作者、署名和版权字段。' : 'Includes author, credit and copyright fields.'}
          </span>
        )}
        {!valid && <InlineNotice tone="error">{labels.folder_not_found}</InlineNotice>}
        <div className={styles.actions}>
          <input
            hidden
            ref={input}
            type="file"
            accept={accepts}
            multiple
            onChange={e => {
              append(e.target.files)
              e.target.value = ''
            }}
          />
          <Button size="sm" icon={<PlusIcon />} onClick={() => input.current?.click()}>
            {text.add}
          </Button>
          <span aria-live="polite">{over ? text.release : text.drop}</span>
          <Button size="sm" variant="ghost" disabled={!entries.length} onClick={() => setEntries([])}>
            {text.clear}
          </Button>
        </div>
        <div className={styles.summary}>
          {text.total} {bytes(total, locale)} · {text.available}{' '}
          {available === undefined ? '—' : bytes(available, locale)}
        </div>
        {shortage && (
          <InlineNotice tone="warning" live="polite">
            {text.quota}
          </InlineNotice>
        )}
        <div className={styles.files} data-over={over || undefined}>
          {entries.length ? (
            <List size="lg" aria-label={text.count}>
              {entries.map(({ id, file, preview, error }) => (
                <ListItem
                  key={id}
                  wrap={!!error}
                  title={file.name}
                  description={
                    bytes(file.size, locale) +
                    (error ? ' · ' + text[error] : !preview ? ' · ' + text.checking : '')
                  }
                  leading={
                    <div className={styles.thumb}>
                      {preview ? <Thumbnail blob={preview} /> : <FileImageIcon />}
                    </div>
                  }
                  trailing={
                    <IconButton
                      size="sm"
                      aria-label={text.remove + ' ' + file.name}
                      onClick={() => remove(id)}
                    >
                      <XIcon />
                    </IconButton>
                  }
                />
              ))}
            </List>
          ) : (
            <p>{text.empty}</p>
          )}
        </div>
      </div>
    </Dialog>
  )
}
