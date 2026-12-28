import { ContentChange } from '../uploads/ContentChange'
import { retention } from '../protection'
import { useEffect, useId, useRef, useState } from 'react'
import { AccountError } from '@gofurry/account/client'
import { Button } from '../../../ui/actions/Actions'
import { Dialog, ConfirmDialog } from '../../../ui/floating/Dialog'
import { TextField } from '../../../ui/fields/TextField'
import { useToast } from '../../../ui/feedback/Toast'
import { FolderPicker } from '../folders/FolderPicker'
import { root } from '../folders/folders'
import { galleryText } from '../folders/gallery-text'
import type { Picture, CollectionProps } from '../images/images'
import { imageText } from '../images/image-text'
import { bytes } from '../uploads/bytes'
import { problem } from './organize'
import { organizeText } from './organize-text'
import { Failure, ManageTags, TagPicker } from './tags'
import styles from './Tools.module.scss'

type Kind = 'edit' | 'editTags' | 'move' | 'delete' | 'add_tags' | 'remove_tags'
type Action = { kind: Kind; rows: Picture[]; batch: boolean }
export function safeSource(value: string) {
  if (/[\s\\]/u.test(value) || !/^https?:\/\//i.test(value)) return false
  try {
    const u = new URL(value)
    return !!u.hostname && !u.username && !u.password && new TextEncoder().encode(value).length <= 4096
  } catch {
    return false
  }
}

export function useOperations({ collection, locale }: CollectionProps) {
  const [panel, open] = useState<Action | 'manage' | { kind: 'replace' | 'clean'; rows: Picture[] }>()
  const [error, fail] = useState('')
  const [downloading, setDownloading] = useState(false)
  const pending = useRef<AbortController | null>(null)
  const close = () => open(undefined)
  useEffect(() => () => pending.current?.abort(), [])
  async function download(row: Picture) {
    const { gallery, links } = collection
    if (!gallery.tag || pending.current) return
    const op = new AbortController()
    pending.current = op
    fail('')
    setDownloading(true)
    try {
      const url = await links.get(row, 'download', gallery.tag, op.signal)
      if (op.signal.aborted) return
      const link = document.createElement('a')
      link.referrerPolicy = 'no-referrer'
      link.rel = 'noreferrer'
      link.download = row.original_filename
      link.href = url
      link.click()
    } catch (reason) {
      if (!op.signal.aborted && !gallery.sessionChanged(reason) && !collection.stale(reason, row))
        fail(problem(reason, locale))
    } finally {
      pending.current = null
      if (!op.signal.aborted) setDownloading(false)
    }
  }
  const props = { collection, locale, close }
  return {
    download,
    downloading,
    error,
    dismiss: () => fail(''),
    manage: () => open('manage'),
    protect: (image: Picture) => void collection.protect(!image.protected, [image]),
    command: (kind: Kind | 'replace' | 'clean', row?: Picture) => {
      const rows = row ? [row] : collection.selection.rows
      if (kind === 'replace' || kind === 'clean') open({ kind, rows })
      else open({ kind, rows, batch: !row })
    },
    dialogs:
      panel === 'manage' ? (
        <ManageTags {...props} />
      ) : panel && !('batch' in panel) ? (
        <ContentChange {...props} rows={panel.rows} clean={panel.kind === 'clean'} />
      ) : panel ? (
        <Operation {...props} action={panel} />
      ) : null,
  }
}
export type Operations = ReturnType<typeof useOperations>

function Operation({
  collection,
  locale,
  close,
  action,
}: CollectionProps & { close: () => void; action: Action }) {
  const { kind, rows, batch } = action
  const image = rows[0]
  const edit = kind === 'edit' || kind === 'editTags'
  const text = organizeText[locale],
    labels = galleryText[locale],
    info = imageText[locale]
  const title =
    kind === 'editTags' ? info.editTags : kind === 'move' || kind === 'delete' ? labels[kind] : text[kind]
  const [author, setAuthor] = useState(image.author_name ?? '')
  const [source, setSource] = useState(image.source_url ?? '')
  const [tags, setTags] = useState(edit ? (image.tag_ids ?? []) : [])
  const [folder, setFolder] = useState(image.folder_id ?? root)
  const [error, fail] = useState('')
  const [busy, lock] = useState(false)
  const [creating, setCreating] = useState(false)
  const form = useId(),
    toast = useToast()
  const allowed = (id: string) => rows.some(row => (row.folder_id ?? root) !== id)
  const current = rows.every(row =>
    collection.page.images.some(r => r.id === row.id && r.updated_at === row.updated_at),
  )
  const { gallery, selection } = collection
  const pending = busy || creating
  const invalid =
    kind === 'move'
      ? !allowed(folder)
      : kind !== 'delete' && (collection.library.status !== 'ready' || (!edit && !tags.length))
  async function submit() {
    if (pending || invalid || !rows.length || rows.length > 100) return
    if (!current) return fail(text.conflict)
    if (kind === 'edit') {
      if ([...author.trim().normalize()].length > 128 || /[\p{Cc}\p{Zl}\p{Zp}]/u.test(author.trim()))
        return fail(text.invalid_author)
      if (source.trim() && !safeSource(source.trim())) return fail(text.invalid_source)
    }
    lock(true)
    fail('')
    try {
      if (edit) {
        await collection.update(image.id, 'PATCH', {
          ...(kind === 'edit' ? { author_name: author.trim(), source_url: source.trim() } : {}),
          tag_ids: tags,
          expected_updated_at: image.updated_at,
        })
      } else if (kind === 'move') await collection.moveImages(rows, folder === root ? null : folder, batch)
      else if (!batch) await collection.change(image, undefined)
      else {
        const ids = rows.map(r => r.id)
        await collection.update(
          'batch',
          'POST',
          {
            action: kind,
            image_ids: ids,
            expected_updated_at: Object.fromEntries(rows.map(r => [r.id, r.updated_at])),
            ...(kind === 'delete' ? {} : { tag_ids: tags }),
          },
          kind === 'delete' ? ids : [],
        )
      }
      if (batch) selection.reset()
      if (kind !== 'move')
        toast.show({
          message: kind === 'delete' ? info.deleted : edit ? info.saved : info.tagged,
          tone: 'success',
        })
      close()
    } catch (reason) {
      if (!batch && collection.stale(reason, image)) close()
      else if (!gallery.sessionChanged(reason))
        fail(
          reason instanceof AccountError && reason.message === 'folder_not_found'
            ? labels.folder_not_found
            : problem(reason, locale),
        )
    } finally {
      lock(false)
    }
  }
  const cancel = () => {
    if (!pending) close()
  }
  const shared = {
    open: true,
    onOpenChange: (next: boolean) => {
      if (!next) cancel()
    },
    title,
  }
  const details = batch ? text.count(rows.length) : image.original_filename
  if (kind === 'delete')
    return (
      <ConfirmDialog
        {...shared}
        danger
        disablePointerDismissal
        cancelLabel={labels.cancel}
        confirmLabel={labels.delete}
        pending={busy}
        onConfirm={submit}
        description={
          (rows.some(row => row.protected) ? retention[locale].warning + ' ' : '') +
          (batch
            ? text.deleteCount(rows.length) +
              ' · ' +
              bytes(
                rows.reduce((n, r) => n + r.bytes, 0),
                locale,
              )
            : image.original_filename + ' · ' + info.remove)
        }
      >
        <Failure collection={collection} locale={locale} error={error} />
      </ConfirmDialog>
    )
  const fieldError = kind === 'edit' && (error === text.invalid_source || error === text.invalid_author)
  return (
    <Dialog
      {...shared}
      description={details}
      disablePointerDismissal={pending}
      footer={
        <>
          <Button variant="ghost" disabled={pending} onClick={cancel}>
            {labels.cancel}
          </Button>
          <Button type="submit" form={form} variant="primary" loading={busy} disabled={invalid || creating}>
            {edit ? labels.save : title}
          </Button>
        </>
      }
    >
      <form
        id={form}
        noValidate
        className={styles.filters}
        onSubmit={e => {
          e.preventDefault()
          void submit()
        }}
      >
        {kind === 'move' ? (
          <FolderPicker
            tree={gallery.tree}
            locale={locale}
            allowed={allowed}
            value={folder}
            onChange={setFolder}
            disabled={pending}
          />
        ) : (
          <>
            {kind === 'edit' && (
              <>
                <TextField
                  label={text.author}
                  readOnly={pending}
                  value={author}
                  error={error === text.invalid_author ? error : undefined}
                  onChange={e => {
                    setAuthor(e.target.value)
                    fail('')
                  }}
                />
                <TextField
                  label={text.source}
                  type="url"
                  readOnly={pending}
                  value={source}
                  error={error === text.invalid_source ? error : undefined}
                  onChange={e => {
                    setSource(e.target.value)
                    fail('')
                  }}
                />
              </>
            )}
            <TagPicker
              collection={collection}
              locale={locale}
              value={tags}
              change={setTags}
              disabled={busy}
              savingTag={creating}
              creating={setCreating}
              create={kind !== 'remove_tags'}
            />
          </>
        )}
        {!fieldError && <Failure collection={collection} locale={locale} error={error} />}
      </form>
    </Dialog>
  )
}
