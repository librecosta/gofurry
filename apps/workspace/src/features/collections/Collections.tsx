import { createContext, useContext, useState, useEffect, useRef, type ReactNode } from 'react'
import { request, write } from '@gofurry/account/client'
import { BookOpenIcon } from '@phosphor-icons/react/dist/csr/BookOpen'
import { LinkIcon } from '@phosphor-icons/react/dist/csr/Link'
import { ImagesSquareIcon } from '@phosphor-icons/react/dist/csr/ImagesSquare'
import { NavItem } from '../../ui/navigation/SidebarNavigation'
import { Button } from '../../ui/actions/Actions'
import { Dialog } from '../../ui/floating/Dialog'
import { Menu, MenuItem } from '../../ui/floating/Menu'
import { Select } from '../../ui/fields/Select'
import { TextField } from '../../ui/fields/TextField'
import { follow } from '../../app/routes/navigation'
import { albumsPath, sharesPath, galleryPath, albumID } from '../../app/routes/paths'
import type { Locale } from '../../i18n/preferences'
import { Shares, Sharing, type Source, type LinkRecord } from './Shares'
import style from './Collections.module.scss'
export type Album = {
  id: string
  name: string
  description: string
  version: number
  cover?: string
  total: number
  shared: boolean
  updated_at: string
}
export const albumURL = (id: string) => albumsPath + id + '/'
export const picking = () => new URLSearchParams(location.search).get('collect')
export function CollectionNav({ locale }: { locale: Locale }) {
  const zh = locale === 'zh'
  return (
    <>
      <NavItem
        icon={BookOpenIcon}
        label={zh ? '相册' : 'Albums'}
        current={location.pathname.startsWith(albumsPath)}
        href={albumsPath}
        onClick={e => follow(e)}
      />
      <NavItem
        icon={LinkIcon}
        label={zh ? '分享管理' : 'Shared links'}
        current={location.pathname === sharesPath}
        href={sharesPath}
        onClick={e => follow(e)}
      />
    </>
  )
}
export function Cover({ id, tag }: { id?: string; tag: string }) {
  const ref = useRef<HTMLDivElement>(null)
  const [url, set] = useState('')
  useEffect(() => {
    set('')
    if (!id) return
    const c = new AbortController()
    const io = new IntersectionObserver(entries => {
      if (entries.some(e => e.isIntersecting)) {
        io.disconnect()
        void request<{ url: string }>('gallery/images/' + id + '/access?variant=thumbnail', {
          headers: { 'X-GoFurry-Session': tag },
          signal: c.signal,
        })
          .then(x => {
            if (!c.signal.aborted) set(x.url)
          })
          .catch(() => {})
      }
    })
    io.observe(ref.current!)
    return () => {
      c.abort()
      io.disconnect()
    }
  }, [tag, id])
  return (
    <div ref={ref} className={style.cover}>
      {url ? <img src={url} alt="" onError={() => set('')} /> : <ImagesSquareIcon size={30} />}
    </div>
  )
}
type Box =
  | { kind: 'create' | 'edit' | 'delete' | 'choose'; album?: Album; images?: string[] }
  | { kind: 'share'; source: Source; link?: LinkRecord }
function useModel(tag: string, locale: Locale, uid: number, revision: number) {
  const zh = locale === 'zh'
  const [albums, setAlbums] = useState<Album[]>([])
  const [limit, setLimit] = useState<number>()
  const [box, open] = useState<Box>()
  const [error, fail] = useState('')
  const [busy, setBusy] = useState(false)
  const [change, reload] = useState(0)
  const album = albums.find(a => a.id === albumID())
  const picker = albums.find(a => a.id === picking())
  const refresh = () => reload(n => n + 1)
  useEffect(() => {
    if (!location.pathname.startsWith(albumsPath) && !picker && !picking() && box?.kind !== 'choose') return
    const c = new AbortController()
    write<{ albums: Album[]; limit: number }>(tag, 'gallery/albums', 'POST', { action: 'list' }, c.signal)
      .then(r => {
        if (!c.signal.aborted) {
          setAlbums(r.albums)
          setLimit(r.limit)
        }
      })
      .catch(() => {
        if (!c.signal.aborted) fail(zh ? '无法读取相册' : 'Could not load albums')
      })
    return () => c.abort()
  }, [tag, revision, change, box?.kind, zh])
  async function apply(action: string, a?: Album, images?: string[], extra?: object) {
    if (busy) return
    setBusy(true)
    fail('')
    try {
      const data = await write<{ id: string }>(tag, 'gallery/albums', 'POST', {
        action,
        id: a?.id,
        version: a?.version,
        images,
        ...extra,
      })
      if (action === 'delete' && album) {
        location.assign(albumsPath)
        return
      }
      if (action === 'create') {
        location.assign(albumURL(data.id))
        return
      }
      open(undefined)
      refresh()
    } catch (e) {
      fail(
        e instanceof Error && e.message === 'album_limit'
          ? zh
            ? '已达到相册上限'
            : 'Album limit reached'
          : zh
            ? '未完成，请检查名称或刷新后重试。'
            : 'Check the album name or reload and retry.',
      )
    } finally {
      setBusy(false)
    }
  }
  const share = (source: Source, link?: LinkRecord) => open({ kind: 'share', source, link })
  return {
    tag,
    zh,
    albums,
    limit,
    box,
    open,
    album,
    picker,
    apply,
    busy,
    error,
    fail,
    change,
    refresh,
    share,
    uid,
  }
}
const Context = createContext<ReturnType<typeof useModel> | null>(null)
export const useAlbums = () => useContext(Context)!
export function Collections({
  children,
  tag,
  locale,
  uid,
  revision,
}: {
  children: ReactNode
  tag: string
  locale: Locale
  uid: number
  revision: number
}) {
  const value = useModel(tag, locale, uid, revision)
  const { box, open, error, fail, zh } = value
  const close = () => {
    open(undefined)
    fail('')
  }
  return (
    <Context.Provider value={value}>
      {children}
      {box?.kind === 'share' ? (
        <Sharing source={box.source} previous={box.link} close={close} />
      ) : box ? (
        <AlbumDialog box={box} close={close} />
      ) : error ? (
        <Dialog open title={zh ? '相册' : 'Albums'} closeLabel={zh ? '关闭' : 'Close'} onOpenChange={close}>
          {error}
        </Dialog>
      ) : null}
    </Context.Provider>
  )
}
function AlbumDialog({ box, close }: { box: Exclude<Box, { kind: 'share' }>; close: () => void }) {
  const { apply, busy, error, albums, zh } = useAlbums()
  const [name, setName] = useState(box.album?.name ?? '')
  const [description, setDescription] = useState(box.album?.description ?? '')
  const [selected, set] = useState('')
  const chosen = albums.find(a => a.id === selected)
  const del = box.kind === 'delete',
    add = box.kind === 'choose'
  const title = del
    ? zh
      ? '删除相册'
      : 'Delete album'
    : add
      ? zh
        ? '加入相册'
        : 'Add to album'
      : box.album
        ? zh
          ? '编辑相册'
          : 'Edit album'
        : zh
          ? '新建相册'
          : 'New album'
  return (
    <Dialog
      open
      title={title}
      closeLabel={zh ? '关闭' : 'Close'}
      onOpenChange={v => {
        if (!v) close()
      }}
      footer={
        <>
          <Button variant="ghost" onClick={close}>
            {zh ? '取消' : 'Cancel'}
          </Button>
          <Button
            variant="primary"
            loading={busy}
            disabled={add ? !chosen : !name.trim()}
            onClick={() =>
              void apply(add ? 'add' : box.kind, chosen ?? box.album, box.images, { name, description })
            }
          >
            {del ? title : zh ? '确定' : 'Confirm'}
          </Button>
        </>
      }
    >
      <div className={style.form}>
        {del ? (
          <p>
            {name} ·{' '}
            {zh
              ? '相册分享将被撤销，图库原图会保留。'
              : 'Links to this album will be revoked. Photos remain in the library.'}
          </p>
        ) : add ? (
          <>
            <Select
              label={title}
              value={selected}
              onValueChange={v => set(v ?? '')}
              options={albums.map(a => ({ label: a.name, value: a.id }))}
            />
            <a href={albumsPath}>{zh ? '管理相册' : 'Manage albums'}</a>
          </>
        ) : (
          <>
            <TextField
              label={zh ? '名称' : 'Name'}
              value={name}
              maxLength={100}
              onChange={e => setName(e.target.value)}
            />
            <TextField
              label={zh ? '描述' : 'Description'}
              value={description}
              maxLength={2000}
              onChange={e => setDescription(e.target.value)}
            />
          </>
        )}
        {error && <span role="alert">{error}</span>}
      </div>
    </Dialog>
  )
}
export function AlbumTools({ album: a }: { album: Album }) {
  const { zh, open, apply, share, busy } = useAlbums()
  const label = zh ? '相册操作' : 'Album actions'
  return (
    <Menu
      label={label}
      trigger={
        <Button size="sm" disabled={busy} aria-label={label}>
          •••
        </Button>
      }
    >
      <MenuItem label={zh ? '编辑相册' : 'Edit album'} onClick={() => open({ kind: 'edit', album: a })} />
      <MenuItem
        label={zh ? '分享相册' : 'Share album'}
        onClick={() => share({ kind: 'album', target: a.id })}
      />
      <MenuItem
        label={zh ? '查看已有分享' : 'Existing links'}
        onClick={() => location.assign(sharesPath + '?target=' + a.id)}
      />
      <MenuItem label={zh ? '相册上移' : 'Move album up'} onClick={() => void apply('up', a)} />
      <MenuItem label={zh ? '相册下移' : 'Move album down'} onClick={() => void apply('down', a)} />
      <MenuItem
        label={zh ? '删除相册' : 'Delete album'}
        tone="danger"
        onClick={() => open({ kind: 'delete', album: a })}
      />
    </Menu>
  )
}
export function CollectionHome() {
  const { tag, zh, open, albums, limit } = useAlbums()
  const [term, set] = useState('')
  if (location.pathname === sharesPath) return <Shares />
  const shown = albums.filter(a => (a.name + ' ' + a.description).toLowerCase().includes(term.toLowerCase()))
  return (
    <main data-workspace-design="" data-surface="canvas" className={style.page}>
      <div className={style.tools}>
        <h1>
          {zh ? '相册' : 'Albums'} <small>{limit && albums.length + ' / ' + limit}</small>
        </h1>
        <TextField
          type="search"
          hideLabel
          label={zh ? '搜索相册' : 'Search albums'}
          placeholder={zh ? '搜索相册' : 'Search albums'}
          value={term}
          onChange={e => set(e.target.value)}
        />
        <Button variant="primary" onClick={() => open({ kind: 'create' })}>
          {zh ? '新建相册' : 'New album'}
        </Button>
      </div>
      <div className={style.grid}>
        {shown.map(a => (
          <article key={a.id}>
            <a href={albumURL(a.id)} onClick={e => follow(e)}>
              <Cover id={a.cover} tag={tag} />
              <strong>{a.name}</strong>
            </a>
            <div className={style.tools}>
              <small>
                {a.total} {zh ? '张' : 'photos'} · {new Date(a.updated_at).toLocaleDateString()}{' '}
                {a.shared && <LinkIcon aria-label={zh ? '已分享' : 'Shared'} />}
              </small>
              <AlbumTools album={a} />
            </div>
          </article>
        ))}
      </div>
      {!shown.length && (
        <p>
          {!limit
            ? '…'
            : term
              ? zh
                ? '没有匹配的相册'
                : 'No matching albums'
              : zh
                ? '创建相册，整理图库中的图片。'
                : 'Create an album to organize your photos.'}
        </p>
      )}
    </main>
  )
}
export function PhotoTools({ ids, member }: { ids: string[]; member?: boolean }) {
  const { zh, open, apply, album, picker, share } = useAlbums()
  if (!ids.length) return null
  return (
    <>
      <MenuItem
        label={zh ? '创建分享' : 'Create link'}
        onClick={() => share({ kind: ids.length > 1 ? 'selection' : 'image', images: ids })}
      />
      {ids.length === 1 && (
        <MenuItem
          label={zh ? '查看已有分享' : 'Existing links'}
          onClick={() => location.assign(sharesPath + '?target=' + ids[0])}
        />
      )}
      <MenuItem
        label={
          picker
            ? member
              ? zh
                ? '已在相册'
                : 'In album'
              : (zh ? '加入 ' : 'Add to ') + picker.name
            : zh
              ? '加入相册'
              : 'Add to album'
        }
        disabled={!!picker && member}
        onClick={() => (picker ? void apply('add', picker, ids) : open({ kind: 'choose', images: ids }))}
      />
      {album && (
        <>
          {ids.length === 1 && (
            <>
              <MenuItem
                label={zh ? '设为封面' : 'Set as cover'}
                onClick={() => void apply('cover', album, ids)}
              />
              <MenuItem
                label={zh ? '向前移动' : 'Move earlier'}
                onClick={() => void apply('up', album, ids)}
              />
              <MenuItem
                label={zh ? '向后移动' : 'Move later'}
                onClick={() => void apply('down', album, ids)}
              />
            </>
          )}
          <MenuItem
            label={zh ? '移出相册' : 'Remove from album'}
            onClick={() => void apply('remove', album, ids)}
          />
        </>
      )}
    </>
  )
}
export function FolderTools({ id }: { id: string }) {
  const { zh, share } = useAlbums()
  return (
    <>
      <MenuItem
        label={zh ? '分享文件夹' : 'Share folder'}
        onClick={() => share({ kind: 'folder', target: id })}
      />
      <MenuItem
        label={zh ? '查看已有分享' : 'Existing links'}
        onClick={() => location.assign(sharesPath + '?target=' + id)}
      />
    </>
  )
}
export function AlbumHeader({ upload }: { upload: ReactNode }) {
  const { album, picker, zh } = useAlbums()
  if (picker)
    return (
      <div className={style.tools}>
        <strong>
          {zh ? '添加至 ' : 'Adding to '}
          {picker.name}
        </strong>
        <a href={albumURL(picker.id)}>{zh ? '返回相册' : 'Back to album'}</a>
      </div>
    )
  if (!album) return null
  return (
    <div className={style.tools}>
      <a href={albumsPath}>{zh ? '相册' : 'Albums'}</a>
      <section style={{ flex: '1 1 160px', minWidth: 0 }}>
        <h1>
          {album.name} <small>{album.total}</small>
        </h1>
        {album.description && (
          <small className={style.note} title={album.description}>
            {album.description}
          </small>
        )}
      </section>
      <Button onClick={() => location.assign(galleryPath + '?collect=' + album.id)}>
        {zh ? '从图库添加' : 'Add from library'}
      </Button>
      {upload}
      <Button onClick={() => location.assign(sharesPath + '?target=' + album.id)}>
        {zh ? '查看分享' : 'Links'}
      </Button>
      <AlbumTools album={album} />
    </div>
  )
}
