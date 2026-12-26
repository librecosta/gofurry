import { useEffect, useRef, useState, type DragEvent } from 'react'
import { Dialog } from '@base-ui/react/dialog'
import { FolderIcon } from '@phosphor-icons/react/dist/csr/Folder'
import { FileImageIcon } from '@phosphor-icons/react/dist/csr/FileImage'
import { PlusIcon } from '@phosphor-icons/react/dist/csr/Plus'
import { XIcon } from '@phosphor-icons/react/dist/csr/X'
import { CaretDownIcon } from '@phosphor-icons/react/dist/csr/CaretDown'
import { check, type Entry } from './review-files'
import { Button, IconButton } from '../../../ui/components/Button'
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
    choose: 'Choose a folder',
    drop: 'Drop more images here',
    empty: 'No images selected',
    checking: 'Checking…',
    invalid: 'Unsupported, damaged or oversized image',
    zero: 'Empty file',
    large: 'File exceeds 50 MiB',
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
    choose: '选择文件夹',
    drop: '可继续拖入图片',
    empty: '尚未选择图片',
    checking: '正在检查…',
    invalid: '图片格式不支持、文件损坏或超出限制',
    zero: '文件为空',
    large: '文件超过 50 MiB',
    failed: '无法读取此文件',
    duplicate: '已在列表中',
    quota: '原图合计超过可用容量，实际去重与容量由服务器确认。',
  },
}

export const accepts = 'image/jpeg,image/png,image/webp,image/avif'
export const externalFiles = (event: DragEvent) =>
  event.dataTransfer.types.includes('Files') && !event.dataTransfer.types.includes('text/uri-list')

type Props = {
  locale: Locale
  tree: FolderTree
  initialFolder: string | null
  initialFiles: File[]
  available?: number
  onClose: () => void
  onUpload: (files: File[], destination: string | null) => void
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

export function UploadFileList({
  locale,
  entries,
  remove,
}: {
  locale: Locale
  entries: Entry[]
  remove: (id: number) => void
}) {
  const text = copy[locale]
  return entries.length ? (
    <ul className={styles.files}>
      {entries.map(({ id, file, preview, error }) => (
        <li key={id}>
          <div className={styles.thumb}>{preview ? <Thumbnail blob={preview} /> : <FileImageIcon />}</div>
          <div className={styles.info}>
            <bdi title={file.name}>{file.name}</bdi>
            <small>
              {bytes(file.size, locale)}
              {error ? <span> · {text[error]}</span> : !preview ? ' · ' + text.checking : null}
            </small>
          </div>
          <IconButton aria-label={text.remove + ' ' + file.name} size="small" onClick={() => remove(id)}>
            <XIcon />
          </IconButton>
        </li>
      ))}
    </ul>
  ) : (
    <p className={styles.empty}>{text.empty}</p>
  )
}

export function UploadReviewDialog({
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
  const next = useRef(initialFiles.length)
  const [entries, setEntries] = useState<Entry[]>(() => initialFiles.map((file, id) => ({ file, id })))
  const [over, setOver] = useState(false)
  const [target, setTarget] = useState(initialFolder ?? root)
  const [choosing, setChoosing] = useState(false)
  const input = useRef<HTMLInputElement>(null)
  const title = useRef<HTMLHeadingElement>(null)
  const destination = useRef<HTMLButtonElement>(null)
  const submitted = useRef(false)
  const pending = entries.find(row => !row.error && !row.preview)
  const ready = entries.filter(row => row.preview)
  const total = entries.reduce((n, row) => n + row.file.size, 0)
  const shortage = available !== undefined && ready.reduce((n, row) => n + row.file.size, 0) > available
  const valid = target === root || tree.byId.has(target)
  const name =
    target === root
      ? labels.root
      : tree
          .ancestors(target)
          .map(row => row.name)
          .join(' / ')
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

  function append(files: FileList | null) {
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
    )
    onClose()
  }
  return (
    <Dialog.Root
      open
      onOpenChange={open => {
        if (!open) onClose()
      }}
    >
      <Dialog.Portal>
        <Dialog.Backdrop
          className="backdrop"
          onDragOver={e => e.preventDefault()}
          onDrop={e => e.preventDefault()}
        />
        <Dialog.Popup
          initialFocus={title}
          className={styles.review}
          data-over={over}
          onDragOver={e => {
            e.preventDefault()
            setOver(externalFiles(e))
          }}
          onDragLeave={e => {
            if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setOver(false)
          }}
          onDrop={e => {
            e.preventDefault()
            setOver(false)
            if (externalFiles(e)) append(e.dataTransfer.files)
          }}
        >
          <header>
            <Dialog.Title ref={title} tabIndex={-1}>
              {text.title}
            </Dialog.Title>
            <IconButton aria-label={appText[locale].close} onClick={onClose}>
              <XIcon />
            </IconButton>
          </header>
          <div className={styles.body}>
            <button
              ref={destination}
              className={styles.destination}
              type="button"
              aria-expanded={choosing}
              title={name}
              onClick={() => setChoosing(!choosing)}
            >
              <FolderIcon weight="duotone" />
              {text.destination}
              <bdi>{valid ? name : labels.folder_not_found}</bdi>
              <CaretDownIcon />
            </button>
            {choosing && (
              <FolderPicker
                label={text.choose}
                tree={tree}
                value={target}
                locale={locale}
                onChange={id => {
                  setTarget(id)
                  setChoosing(false)
                  destination.current?.focus()
                }}
              />
            )}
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
              <Button onClick={() => input.current?.click()} size="small">
                <PlusIcon />
                {text.add}
              </Button>
              <span>{text.drop}</span>
              <Button size="small" variant="ghost" disabled={!entries.length} onClick={() => setEntries([])}>
                {text.clear}
              </Button>
            </div>
            <UploadFileList locale={locale} entries={entries} remove={remove} />
          </div>
          <footer>
            <Dialog.Description>
              {text.count} {entries.length} · {text.total} {bytes(total, locale)} · {text.available}{' '}
              {available === undefined ? '—' : bytes(available, locale)}
            </Dialog.Description>
            {shortage && <p role="status">{text.quota}</p>}
            <div>
              <Button onClick={onClose}>{labels.cancel}</Button>
              <Button variant="primary" disabled={!!pending || !ready.length || !valid} onClick={submit}>
                {text.upload} ({ready.length})
              </Button>
            </div>
          </footer>
        </Dialog.Popup>
      </Dialog.Portal>
    </Dialog.Root>
  )
}
