import { useEffect, useRef, useState } from 'react'
import { request, write, type Signed } from '@gofurry/account/client'
import { Button } from '../ui/actions'
import { Checkbox } from '../ui/choices'
import { Dialog } from '../ui/dialogs'
import { TextField } from '../ui/fields'
import { SelectField } from '../ui/picker-fields'
import { label, safeGet, filename, extension, fetchPicture, type Load, type Photo, type Data } from './access'
import css from '../Shared.module.scss'
type Folder = { id: string; name: string; parent_id?: string | null }
export function CopyDialog({
  self,
  photos,
  data,
  z,
  load,
  close,
}: {
  self: Signed
  photos: Photo[]
  data: Data
  z: boolean
  load: Load
  close: () => void
}) {
  const tag = self.session_tag,
    key = 'gf.share-folder.' + self.uid
  const [folders, list] = useState<Folder[]>(),
    [albums, setAlbums] = useState<Folder[]>([])
  const [album, choose] = useState(''),
    [folder, select] = useState(''),
    [newName, rename] = useState('')
  const [structure, preserve] = useState(false),
    [sub, group] = useState(false)
  const [result, finish] = useState(''),
    [progress, tick] = useState(0),
    [busy, setBusy] = useState(false)
  const [path, setPath] = useState(''),
    [error, fail] = useState('')
  const controller = useRef<AbortController | null>(null)
  useEffect(() => {
    const c = new AbortController()
    fail('')
    list(undefined)
    Promise.all([
      request<{ folders: Folder[] }>('gallery/folders', {
        headers: { 'X-GoFurry-Session': tag },
        signal: c.signal,
      }),
      write<{ albums: Folder[] }>(tag, 'gallery/albums', 'POST', { action: 'list' }, c.signal),
    ])
      .then(([f, a]) => {
        if (c.signal.aborted) return
        list(f.folders)
        setAlbums(a.albums)
        const last = safeGet('localStorage', key)
        select(f.folders.find(x => x.id === last)?.id ?? '')
      })
      .catch(e => {
        // Strict Mode can cancel the first load after its replacement has started.
        if (!c.signal.aborted) fail(label(z, e.message, 'destinations'))
      })
    return () => {
      c.abort()
      controller.current?.abort()
    }
  }, [tag, key, z])
  const root = z ? '根目录' : 'Root',
    cancel = z ? '关闭' : 'Close'
  const caption = z ? '保存到我的图库' : 'Save to my gallery'
  async function save() {
    if (!folders || busy) return
    setBusy(true)
    fail('')
    const task = new AbortController()
    controller.current = task
    const { signal } = task
    let stage = 'import_init'
    try {
      const { importPhoto } = await import('../../../../workspace/src/features/gallery/uploads/upload-queue')
      signal.throwIfAborted()
      stage = 'folder_create'
      const known = [...folders]
      async function make(parent: string, name: string, existing: boolean) {
        const previous = known.find(f => f.name === name && (f.parent_id ?? '') === parent)
        if (existing && previous) return previous.id
        const row = await write<Folder>(
          tag,
          'gallery/folders',
          'POST',
          { parent_id: parent || null, name },
          signal,
        )
        known.push(row)
        return row.id
      }
      let base = folder
      if (newName.trim()) base = await make(base, newName.trim(), false)
      try {
        localStorage.setItem(key, base)
      } catch {}
      if (sub)
        base = await make(
          base,
          Array.from(data.title || 'GoFurry')
            .slice(0, 64)
            .join(''),
          true,
        )
      setPath('/workspace/gallery/?folder=' + (base || 'root'))
      let saved = 0,
        same = 0
      let failed = 0,
        skipped = 0
      const errors = new Set<string>()
      for (const p of photos) {
        if (signal.aborted) break
        try {
          stage = 'folder_create'
          let parent = base
          if (structure) for (const name of p.path ?? []) parent = await make(parent, name, true)
          stage = 'share_read'
          const { blob, receipt } = await fetchPicture(load, p, 'save', signal)
          if (!receipt) throw Error('import_receipt')
          stage = 'import_failed'
          const outcome = await importPhoto(
            tag,
            new File([blob], p.name ? p.name.replace(/\.[^.]+$/, '') + '.' + extension(p) : filename(p), {
              type: blob.type,
            }),
            parent || null,
            { receipt, album, author: p.author, source: p.source },
            signal,
          )
          if (outcome === 'saved') saved++
          else same++
        } catch (e) {
          if (signal.aborted) break
          const reason = (e as Error).message
          if (['trash', 'pending'].includes(reason)) skipped++
          else if (reason === 'credit_failed') saved++
          else failed++
          errors.add(label(z, reason === 'error' ? stage : reason, stage))
        }
        tick(n => n + 1)
      }
      const remaining = photos.length - saved - same - failed - skipped
      finish(
        (z
          ? '已保存 ' + saved + '，已存在 ' + same + '，失败 ' + failed
          : 'Saved ' + saved + ' · Existing ' + same + ' · Failed ' + failed) +
          (skipped ? (z ? '，跳过 ' : ' · Skipped ') + skipped : '') +
          (remaining ? (z ? '，取消 ' : ' · Cancelled ') + remaining : '') +
          ' ' +
          [...errors].join(' '),
      )
    } catch (e) {
      if (signal.aborted) finish(z ? '已取消' : 'Cancelled')
      else fail(label(z, (e as Error).message, stage))
    } finally {
      controller.current = null
      setBusy(false)
    }
  }
  function folderLabel(f: Folder) {
    const names = [f.name]
    let parent = f.parent_id
    while (parent) {
      const p = folders?.find(x => x.id === parent)
      if (!p) break
      names.unshift(p.name)
      parent = p.parent_id
    }
    return names.join(' / ')
  }
  return (
    <Dialog
      title={caption}
      closeLabel={cancel}
      control={{
        open: true,
        onOpenChange: v => {
          if (!v) {
            if (busy) controller.current?.abort()
            else close()
          }
        },
      }}
      footer={
        <>
          <Button variant="ghost" onClick={() => (busy ? controller.current?.abort() : close())}>
            {busy ? (z ? '停止' : 'Stop') : cancel}
          </Button>
          {!result && (
            <Button disabled={!folders || busy} onClick={() => void save()}>
              {busy ? progress + ' / ' + photos.length : caption}
            </Button>
          )}
        </>
      }
    >
      {result ? (
        <p role="status" className={css.outcome}>
          {result} {path && <a href={path}>{z ? '打开目录' : 'Open folder'}</a>}
        </p>
      ) : (
        <div className={css.form}>
          <small>
            {photos.length + (z ? ' 张' : ' photos')} ·{' '}
            {data.download === 'preview'
              ? z
                ? '预览图'
                : 'Preview'
              : data.strip
                ? z
                  ? '清理后的原图'
                  : 'Clean original'
                : z
                  ? '原图'
                  : 'Original'}{' '}
            · {z ? '预计最多新增 ' : 'Up to '}
            {(photos.reduce((s, p) => s + p.bytes, 0) / 1e6).toFixed(2)} MB
          </small>
          <SelectField
            label={z ? '保存至' : 'Save to'}
            value={folder}
            onValueChange={v => select(v || '')}
            options={[
              { label: root, value: '' },
              ...(folders ?? []).map(f => ({ value: f.id, label: folderLabel(f) })),
            ]}
          />
          <TextField
            label={z ? '新建子目录（可选）' : 'Create subfolder (optional)'}
            value={newName}
            maxLength={64}
            onChange={e => rename(e.target.value)}
          />
          <SelectField
            label={z ? '同时加入相册' : 'Also add to album'}
            value={album}
            onValueChange={v => choose(v || '')}
            options={[
              { value: '', label: z ? '不加入' : 'None' },
              ...albums.map(a => ({ label: a.name, value: a.id })),
            ]}
          />
          {data.kind !== 'image' && (
            <Checkbox
              label={z ? '按分享标题建立子目录' : 'Create a folder with the share title'}
              checked={sub}
              onCheckedChange={group}
            />
          )}
          {photos.some(p => p.path?.length > 0) && (
            <Checkbox
              label={z ? '保留目录结构' : 'Keep folders'}
              checked={structure}
              onCheckedChange={preserve}
            />
          )}
          {error && <span role="alert">{error}</span>}
        </div>
      )}
    </Dialog>
  )
}
