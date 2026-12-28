import { useEffect, useRef, useState, type ReactNode } from 'react'
import { request, write, type Signed, type Self } from '@gofurry/account/client'
import { signIn } from '../account/current'
import { Button } from './ui/actions'
import { Checkbox } from './ui/choices'
import { Dialog } from './ui/dialogs'
import { TextField } from './ui/fields'
import { SelectField } from './ui/picker-fields'
import ContentUnlockDialog from './content-confirmation'
import { mainContentEndpoint } from '../content-preference'
import { Volume, volumeEnd, segment } from '../../../workspace/src/features/resources/volume'
import css from './Shared.module.scss'

type Photo = {
  id: string
  name: string
  author: string
  source: string
  mime: string
  bytes: number
  width: number
  height: number
  path: string[]
  animated: boolean
  grant: string
}
type Data = {
  title: string
  description: string
  identity: string
  kind: string
  items: Photo[]
  total: number
  bulk: boolean
  download: string
  strip: boolean
  save: boolean
  gate?: string
  proof?: string
  endpoint: string
}
type Load = (
  r: { action: string; page?: number; asset?: string; password?: string },
  s?: AbortSignal,
) => Promise<Data>
const messages: Record<string, string[]> = {
  missing: ['内容已移除或链接不可用', 'This link is unavailable.'],
  paused: ['分享已暂停', 'Sharing is paused.'],
  expired: ['分享已过期', 'This link has expired.'],
  revoked: ['分享已撤销', 'This link was revoked.'],
  adult: ['此分享需要成人内容确认。', 'Confirm adult content access to continue.'],
  password: ['请输入访问密码', 'Enter the access password.'],
  wrong: ['访问密码不正确', 'Incorrect password.'],
  rate: ['操作频繁，请稍后重试。', 'Too many requests. Try again later.'],
  privacy: ['此文件无法安全清理，未提供原件。', 'Metadata could not be removed. No original was provided.'],
  error: ['加载失败，请重试。', 'Could not load. Please retry.'],
  trash: ['重复图片在回收站中。', 'Already in trash.'],
  pending: ['重复图片在待清理区。', 'Already pending removal.'],
  album_failed: ['图片已在图库，加入相册失败。', 'Image in library, could not add to album.'],
  credit_failed: ['已保存，作者信息同步失败。', 'Saved without author credit.'],
  storage_limit: ['图库容量不足。', 'Not enough storage.'],
  weekly_bytes_limit: ['本周上传容量不足。', 'Weekly upload limit reached.'],
  weekly_files_limit: ['本周上传数量不足。', 'Weekly file limit reached.'],
  gallery_changed: ['图片或分享已变化。', 'Photo or link changed.'],
  session_changed: ['账户已变更，请刷新。', 'Account changed. Please reload.'],
}
const label = (z: boolean, key: string) => (messages[key] ?? messages.error)[z ? 0 : 1]
const stateKey = 'gf-share-return'
function extension(p: Photo) {
  return p.mime === 'image/jpeg' ? 'jpg' : p.mime.split('/')[1]
}
function filename(p: Photo) {
  return segment(
    { name: (p.name?.replace(/\.[^.]+$/, '') || 'GoFurry') + '.' + extension(p), id: p.id.slice(0, 12) },
    true,
  )
}
function safeGet(store: 'localStorage' | 'sessionStorage', key: string) {
  try {
    return window[store].getItem(key)
  } catch {
    return null
  }
}
function saveBlob(file: Blob, name: string) {
  const a = document.createElement('a')
  a.href = URL.createObjectURL(file)
  a.download = name
  a.click()
  setTimeout(() => URL.revokeObjectURL(a.href), 30000)
}
async function media(data: Data, grant: string, signal?: AbortSignal) {
  const response = await fetch(data.endpoint, {
    method: 'POST',
    headers: { Authorization: 'Bearer ' + grant },
    signal,
    redirect: 'error',
    credentials: 'omit',
    referrerPolicy: 'no-referrer',
    cache: 'no-store',
  })
  if (!response.ok)
    throw Error(response.status === 422 ? 'privacy' : response.status === 429 ? 'rate' : 'error')
  return { blob: await response.blob(), receipt: response.headers.get('X-Import-Receipt') }
}
async function fetchPicture(load: Load, p: Photo, action: string, signal?: AbortSignal) {
  const page = await load({ asset: p.id, action }, signal)
  if (!page.items?.length) throw Error(page.gate ?? 'missing')
  return media(page, page.items[0].grant, signal)
}
function Picture({
  photo: p,
  data,
  load,
  large = false,
  play = false,
  z,
}: {
  photo: Photo
  load: Load
  data: Data
  large?: boolean
  play?: boolean
  z: boolean
}) {
  const ref = useRef<HTMLSpanElement>(null)
  const [url, set] = useState(''),
    [failure, fail] = useState('')
  useEffect(() => {
    let controller: AbortController | undefined
    let url = ''
    set('')
    fail('')
    async function read(signal: AbortSignal) {
      try {
        const response = large
          ? await fetchPicture(load, p, play ? 'download' : 'preview', signal)
          : await media(data, p.grant, signal).catch(() => fetchPicture(load, p, 'thumbnail', signal))
        if (!signal.aborted) {
          url = URL.createObjectURL(response.blob)
          set(url)
        }
      } catch (e) {
        if (!signal.aborted) fail((e as Error).message)
      }
    }
    function release() {
      controller?.abort()
      controller = undefined
      if (url) URL.revokeObjectURL(url)
      url = ''
    }
    const io = new IntersectionObserver(
      entries => {
        if (entries.some(e => e.isIntersecting)) {
          if (!controller) {
            controller = new AbortController()
            void read(controller.signal)
          }
        } else if (!large) {
          release()
          set('')
        }
      },
      { rootMargin: '240px' },
    )
    io.observe(ref.current!)
    return () => {
      release()
      io.disconnect()
    }
  }, [p.id, play, large])
  return (
    <span ref={ref} className={css.image}>
      {url ? (
        <img draggable={false} src={url} alt={p.name || 'GoFurry'} />
      ) : failure ? (
        label(z, failure)
      ) : (
        '…'
      )}
    </span>
  )
}
function Lightbox({ children, z, step }: { children: ReactNode; z: boolean; step: (n: number) => void }) {
  const stage = useRef<HTMLDivElement>(null)
  const [zoom, scale] = useState(1),
    [pos, move] = useState({ x: 0, y: 0 })
  const pointers = useRef(new Map<number, { x: number; y: number }>())
  const fit = () => {
    scale(1)
    move({ x: 0, y: 0 })
  }
  const magnify = (factor: number) => scale(v => Math.max(1, Math.min(10, v * factor)))
  const dist = () => {
    const [a, b] = [...pointers.current.values()]
    return b ? Math.hypot(a.x - b.x, a.y - b.y) : 0
  }
  useEffect(() => {
    const nav = (e: KeyboardEvent) => {
      if (document.querySelector('[role=dialog]') || e.target instanceof HTMLInputElement) return
      if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') step(e.key === 'ArrowLeft' ? -1 : 1)
    }
    window.addEventListener('keydown', nav)
    return () => window.removeEventListener('keydown', nav)
  })
  return (
    <div ref={stage} className={css.stage}>
      <div
        className={css.pan}
        onPointerDown={e => {
          e.currentTarget.setPointerCapture(e.pointerId)
          pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY })
        }}
        onLostPointerCapture={e => pointers.current.delete(e.pointerId)}
        onPointerMove={e => {
          const old = pointers.current.get(e.pointerId)
          if (!old) return
          const previous = dist()
          pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY })
          if (previous) magnify(dist() / previous)
          else move({ x: pos.x + e.clientX - old.x, y: pos.y + e.clientY - old.y })
        }}
        onDoubleClick={() => (zoom > 1 ? fit() : scale(2))}
      >
        <div style={{ transform: 'translate(' + pos.x + 'px,' + pos.y + 'px) scale(' + zoom + ')' }}>
          {children}
        </div>
      </div>
      <div className={css.controls}>
        <Button size="compact" aria-label={z ? '缩小' : 'Zoom out'} onClick={() => magnify(0.8)}>
          −
        </Button>
        <Button size="compact" onClick={fit}>
          {z ? '适应' : 'Fit'}
        </Button>
        <Button size="compact" aria-label={z ? '放大' : 'Zoom in'} onClick={() => magnify(1.25)}>
          +
        </Button>
        <Button
          size="compact"
          onClick={() => {
            if (document.fullscreenElement) void document.exitFullscreen()
            else void stage.current?.requestFullscreen?.()
          }}
        >
          {z ? '全屏' : 'Fullscreen'}
        </Button>
      </div>
    </div>
  )
}

type Folder = { id: string; name: string; parent_id?: string | null }
function CopyDialog({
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
  const controller = useRef(new AbortController())
  useEffect(() => {
    const c = new AbortController()
    controller.current = c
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
      .catch(() => fail(label(z, 'error')))
    return () => c.abort()
  }, [tag, key, z])
  const root = z ? '根目录' : 'Root',
    cancel = z ? '关闭' : 'Close'
  const caption = z ? '保存到我的图库' : 'Save to my gallery'
  async function save() {
    if (!folders || busy) return
    setBusy(true)
    fail('')
    const { signal } = controller.current
    try {
      const { importPhoto } = await import('../../../workspace/src/features/gallery/uploads/upload-queue')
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
      if (sub) base = await make(base, data.title || 'GoFurry', true)
      setPath('/workspace/gallery/?folder=' + (base || 'root'))
      let saved = 0,
        same = 0
      const errors = new Set<string>()
      for (const p of photos) {
        signal.throwIfAborted()
        try {
          let parent = base
          if (structure) for (const name of p.path ?? []) parent = await make(parent, name, true)
          const { blob, receipt } = await fetchPicture(load, p, 'save', signal)
          if (!receipt) throw Error('error')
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
          errors.add(label(z, (e as Error).message))
        }
        tick(n => n + 1)
      }
      const failed = photos.length - saved - same
      finish(
        (z
          ? '已保存 ' + saved + '，已存在 ' + same + '，失败 ' + failed
          : 'Saved ' + saved + ' · Existing ' + same + ' · Failed ' + failed) +
          ' ' +
          [...errors].join(' '),
      )
    } catch (e) {
      fail(label(z, (e as Error).message))
    } finally {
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
          if (!v) close()
        },
      }}
      footer={
        <>
          <Button variant="ghost" onClick={close}>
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
        <p role="status">
          {result} <a href={path}>{z ? '打开目录' : 'Open folder'}</a>
        </p>
      ) : (
        <div className={css.form}>
          <small>
            {photos.length} ·{' '}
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
            maxLength={80}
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

export function Shared({ slug }: { slug: string }) {
  const [z, setZh] = useState(false)
  const [data, show] = useState<Data>(),
    [gate, block] = useState(''),
    [password, enter] = useState('')
  const [confirm, ask] = useState(false),
    focus = useRef<HTMLButtonElement>(null)
  const [busy, wait] = useState(false),
    [error, fail] = useState('')
  const [index, view] = useState(-1),
    [playing, play] = useState(false)
  const [selected, pick] = useState<string[]>([]),
    [copies, copy] = useState<Photo[]>()
  const [self, account] = useState<Signed>(),
    [part, setPart] = useState<{ photos: Photo[]; offset: number }>()
  const [progress, tick] = useState('')
  const token = useRef(''),
    sentinel = useRef<HTMLDivElement>(null)
  const current = useRef<AbortController | null>(null)
  const photos = data?.items ?? [],
    active = photos[index]
  const load: Load = async (r, signal) => {
    const response = await fetch('/shared-access', {
      method: 'POST',
      body: JSON.stringify({ ...r, slug, proof: token.current }),
      headers: { 'Content-Type': 'application/json' },
      cache: 'no-store',
      signal,
    })
    if (!response.ok) throw Error(response.status === 429 ? 'rate' : 'error')
    const d = (await response.json()) as Data
    // Hidden directory paths are null on the wire, including for single images.
    for (const item of d.items ?? []) item.path ??= []
    if (d.proof) {
      token.current = d.proof
      try {
        sessionStorage.setItem('visit.' + slug, d.proof)
      } catch {}
    }
    if (d.gate) {
      block(d.gate)
      show(undefined)
      play(false)
      copy(undefined)
      throw Error(d.gate)
    }
    return d
  }
  async function run(fn: (signal: AbortSignal) => Promise<void>) {
    if (current.current) return
    const c = new AbortController()
    current.current = c
    wait(true)
    fail('')
    try {
      await fn(c.signal)
    } catch (e) {
      if (!c.signal.aborted) fail((e as Error).message)
    } finally {
      if (current.current === c) {
        current.current = null
        wait(false)
        tick('')
      }
    }
  }
  function first(input = '') {
    block('')
    void run(async signal => {
      const d = await load({ action: 'visit', password: input }, signal)
      if (signal.aborted) return
      show(d)
      enter('')
      view(d.total === 1 ? 0 : -1)
    })
  }
  useEffect(() => {
    setZh(navigator.language.startsWith('zh'))
    if (slug === 'return') {
      const saved = safeGet('sessionStorage', stateKey)
      if (saved && /^[0-9a-f]{52}$/.test(saved)) location.replace('/s/' + saved)
      else block('missing')
      return
    }
    if (!/^[0-9a-f]{52}$/.test(slug)) {
      block('missing')
      return
    }
    try {
      token.current = sessionStorage.getItem('visit.' + slug) ?? ''
    } catch {}
    first()
    return () => {
      current.current?.abort()
      current.current = null
    }
  }, [slug])
  useEffect(() => {
    if (data?.save && safeGet('sessionStorage', stateKey) === slug) {
      sessionStorage.removeItem(stateKey)
      const ids: string[] = JSON.parse(sessionStorage.getItem('gf-save-items') ?? '[]')
      sessionStorage.removeItem('gf-save-items')
      pick(ids)
      void run(async signal => {
        const list = await all(signal, ids)
        if (list.length) await save(list, signal)
      })
    }
  }, [data?.save])
  function step(delta: number) {
    play(false)
    if (index + delta < 0) return
    if (index + delta < photos.length) view(index + delta)
    else if (data && data.total > photos.length) more(true)
  }
  function more(advance = false) {
    if (!data || photos.length >= data.total) return
    void run(async signal => {
      const d = await load({ action: 'page', page: Math.ceil(photos.length / 36) }, signal)
      const extra = d.items.filter(i => !photos.some(p => i.id === p.id))
      if (!extra.length) throw Error('gallery_changed')
      show({ ...data, total: d.total, items: [...photos, ...extra] })
      if (advance) view(photos.length)
    })
  }
  useEffect(() => {
    const node = sentinel.current
    if (!node || active || error || busy) return
    const io = new IntersectionObserver(entries => {
      if (entries[0].isIntersecting) more()
    })
    io.observe(node)
    return () => io.disconnect()
  }, [data, active, error, busy])
  useEffect(() => {
    const keys = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !copies && photos.length > 1) {
        view(-1)
        play(false)
      }
    }
    window.addEventListener('keydown', keys)
    return () => window.removeEventListener('keydown', keys)
  }, [copies, photos.length])
  async function all(signal: AbortSignal, ids?: string[]) {
    const list = new Map(photos.map(p => [p.id, p]))
    for (let i = Math.ceil(photos.length / 36); i < Math.ceil((data?.total ?? 0) / 36); i++) {
      if (ids?.every(id => list.has(id))) break
      const d = await load({ action: 'page', page: i }, signal)
      d.items.forEach(p => list.set(p.id, p))
    }
    if ((ids && !ids.every(id => list.has(id))) || (!ids && list.size !== data?.total))
      throw Error('gallery_changed')
    return [...list.values()].filter(p => !ids || ids.includes(p.id))
  }
  async function save(list: Photo[], signal: AbortSignal) {
    const user = await request<Self>('me', { signal })
    if (!user.authenticated) {
      sessionStorage.setItem(stateKey, slug)
      sessionStorage.setItem('gf-save-items', JSON.stringify(list.map(x => x.id)))
      history.replaceState(null, '', '/s/return')
      signIn()
      return
    }
    account(user)
    copy(list)
  }
  async function download(list: Photo[], start: number, signal: AbortSignal) {
    if (list.length === 1) {
      const p = list[0]
      saveBlob((await fetchPicture(load, p, 'download', signal)).blob, filename(p))
      return
    }
    const end = volumeEnd(list, start)
    const zip = new Volume()
    for (let n = start; n < end; n++) {
      tick(n + 1 + ' / ' + list.length)
      const p = list[n]
      const blob = (await fetchPicture(load, p, 'download', signal)).blob
      await zip.add(
        [...p.path.map((name, n) => segment({ name, id: String(n + 1) })), filename(p)].join('/'),
        [new Uint8Array(await blob.arrayBuffer())],
      )
    }
    saveBlob(zip.finish(), 'GoFurry-' + (start + 1) + '-' + end + '.zip')
    setPart(end < list.length ? { photos: list, offset: end } : undefined)
  }
  const count = active ? 1 : selected.length || data?.total
  function take(saving: boolean) {
    void run(async signal => {
      const rows = active
        ? [active]
        : selected.length
          ? photos.filter(p => selected.includes(p.id))
          : await all(signal)
      if (saving) await save(rows, signal)
      else await download(rows, 0, signal)
    })
  }
  const title = data?.title || (z ? '图片分享' : 'Shared photos')
  return (
    <main className={css.page} lang={z ? 'zh-CN' : 'en'}>
      <header>
        <a href={z ? '/zh' : '/'}>
          <img width={128} height={32} src="/brand/gofurry-horizontal.svg" alt="GoFurry" />
        </a>
        <Button size="compact" variant="ghost" onClick={() => setZh(!z)}>
          {z ? 'English' : '中文'}
        </Button>
      </header>
      {!data ? (
        <div className={css.gate}>
          {gate ? <h1>{label(z, gate)}</h1> : busy || !error ? '…' : <p>{label(z, error)}</p>}
          {gate === 'password' || gate === 'wrong' ? (
            <form
              onSubmit={e => {
                e.preventDefault()
                first(password)
              }}
              className={css.form}
            >
              <TextField
                label={z ? '访问密码' : 'Password'}
                autoComplete="off"
                type="password"
                value={password}
                onChange={e => enter(e.target.value)}
              />
              <Button type="submit" disabled={busy || !password}>
                {z ? '继续' : 'Continue'}
              </Button>
            </form>
          ) : gate === 'adult' ? (
            <Button ref={focus} onClick={() => ask(true)}>
              {z ? '确认访问' : 'Confirm access'}
            </Button>
          ) : (
            !busy && (gate || error) && <Button onClick={() => first()}>{z ? '重试' : 'Retry'}</Button>
          )}
          {confirm && (
            <ContentUnlockDialog
              locale={z ? 'zh' : 'en'}
              acceptedBefore={false}
              onClose={() => ask(false)}
              finalFocus={focus}
              onAccept={async body => {
                const res = await fetch(mainContentEndpoint, {
                  method: 'POST',
                  headers: { 'Content-Type': 'application/json' },
                  body: JSON.stringify({ mode: 'NSFW', ...body }),
                })
                if (!res.ok) throw Error()
                ask(false)
                first()
              }}
            />
          )}
        </div>
      ) : (
        <>
          <div className={css.bar}>
            {active && data.total > 1 && (
              <Button
                variant="ghost"
                onClick={() => {
                  view(-1)
                  play(false)
                }}
              >
                {z ? '返回' : 'Back'}
              </Button>
            )}
            <section>
              <h1>
                {title}{' '}
                <small>
                  {active ? index + 1 + ' / ' : ''}
                  {data.total}
                </small>
              </h1>
              {data.identity && <small>{data.identity}</small>}
              {data.description && <p>{data.description}</p>}
            </section>
            {selected.length > 0 && !active && (
              <Button variant="ghost" onClick={() => pick([])}>
                {z ? '清空选择' : 'Clear'}
              </Button>
            )}
            {data.download !== 'view' && !!count && (active || data.bulk || count === 1) && (
              <Button disabled={busy} onClick={() => take(false)}>
                {z ? '下载' : 'Download'} ({count})
              </Button>
            )}
            {data.save && !!count && (
              <Button disabled={busy} onClick={() => take(true)}>
                {z ? '保存到我的图库' : 'Save to my gallery'} ({count})
              </Button>
            )}
            {part && (
              <Button disabled={busy} onClick={() => void run(s => download(part.photos, part.offset, s))}>
                {z ? '下载下一卷' : 'Next ZIP'}
              </Button>
            )}
            {busy && (
              <Button variant="ghost" onClick={() => current.current?.abort()}>
                {progress} {z ? '停止' : 'Stop'}
              </Button>
            )}
          </div>
          {error && <span role="alert">{label(z, error)}</span>}
          {active ? (
            <>
              <Lightbox key={active.id} z={z} step={step}>
                <Picture data={data} photo={active} load={load} z={z} large play={playing} />
              </Lightbox>
              <div className={css.bar}>
                {data.total > 1 && (
                  <>
                    <Button disabled={!index} onClick={() => step(-1)}>
                      {z ? '上一张' : 'Previous'}
                    </Button>
                    <Button disabled={index + 1 >= data.total} onClick={() => step(1)}>
                      {z ? '下一张' : 'Next'}
                    </Button>
                  </>
                )}
                {active.animated &&
                  (data.download === 'original' ? (
                    <Button onClick={() => play(!playing)}>
                      {playing ? (z ? '停止' : 'Stop') : z ? '加载动态原图' : 'Load animated original'}
                    </Button>
                  ) : (
                    <small>{z ? '动画仅展示静态封面' : 'Animation shown as a still cover'}</small>
                  ))}
                <span>{[...active.path, active.name].filter(Boolean).join(' / ')}</span>
                <small>
                  {active.author} {active.source}
                </small>
              </div>
            </>
          ) : (
            <>
              {!data.total && <p>{z ? '此分享暂无可用图片。' : 'No photos available.'}</p>}
              <div className={css.grid}>
                {photos.map((p, n) => (
                  <article
                    key={p.id}
                    style={{
                      flexGrow: p.width / p.height,
                      flexBasis: Math.min(440, Math.max(150, (208 * p.width) / p.height)),
                    }}
                  >
                    <button
                      className={css.photo}
                      aria-label={p.name || (z ? '图片 ' : 'Image ') + (n + 1)}
                      onClick={() => view(n)}
                    >
                      <Picture photo={p} data={data} load={load} z={z} />
                    </button>
                    {(data.save || (data.bulk && data.download !== 'view')) && (
                      <div className={css.pick}>
                        <Checkbox
                          label={String(n + 1)}
                          checked={selected.includes(p.id)}
                          onCheckedChange={v =>
                            pick(old => (v ? [...old, p.id] : old.filter(x => x !== p.id)))
                          }
                        />
                      </div>
                    )}
                    {(p.name || p.path?.length > 0) && (
                      <small>{[...p.path, p.name].filter(Boolean).join(' / ')}</small>
                    )}
                  </article>
                ))}
              </div>
              {photos.length < data.total && (
                <div ref={sentinel}>
                  <Button disabled={busy} onClick={() => more()}>
                    {z ? '加载更多' : 'More'}
                  </Button>
                </div>
              )}
            </>
          )}
          {copies && self && (
            <CopyDialog
              self={self}
              data={data}
              photos={copies}
              close={() => copy(undefined)}
              load={load}
              z={z}
            />
          )}
        </>
      )}
    </main>
  )
}
