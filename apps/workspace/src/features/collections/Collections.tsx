import { useAlbumOrder } from './AlbumOrder'
import { ArrowLeftIcon } from '@phosphor-icons/react/dist/csr/ArrowLeft'
import { PlusIcon } from '@phosphor-icons/react/dist/csr/Plus'
import { DotsThreeIcon } from '@phosphor-icons/react/dist/csr/DotsThree'
import { GearSixIcon } from '@phosphor-icons/react/dist/csr/GearSix'
import { PageHeader } from '../../ui/components/PageHeader'
import { SearchField } from '../../ui/fields/SearchField'
import { Textarea } from '../../ui/fields/Textarea'
import { Tooltip } from '../../ui/floating/Tooltip'
import { EmptyState } from '../../ui/feedback/States'
import { LoadingState } from '../../ui/feedback/Loading'
import { useToast } from '../../ui/feedback/Toast'
import { createContext, useContext, useMemo, useState, useEffect, useRef, type ReactNode } from 'react'
import { write } from '@gofurry/account/client'
import { BookOpenIcon } from '@phosphor-icons/react/dist/csr/BookOpen'
import { LinkIcon } from '@phosphor-icons/react/dist/csr/Link'
import { ImagesSquareIcon } from '@phosphor-icons/react/dist/csr/ImagesSquare'
import { NavItem } from '../../ui/navigation/SidebarNavigation'
import { Button, IconButton } from '../../ui/actions/Actions'
import { Dialog } from '../../ui/floating/Dialog'
import { Menu, MenuItem, MenuSeparator } from '../../ui/floating/Menu'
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
// One observer per signed collection view. Batch only intersecting covers,
// discard grants on unmount and cancel a batch when its last consumer leaves.
function coverReader(tag: string) {
  type Consumer = { id: string; show: (url: string) => void; release?: () => void }
  const consumers = new Map<Element, Consumer>()
  const waiting = new Set<Consumer>()
  let frame = 0
  function flush() {
    frame = 0
    const groups = new Map<string, Consumer[]>()
    for (const item of waiting) {
      if (!groups.has(item.id) && groups.size === 48) break
      const list = groups.get(item.id) ?? []
      list.push(item)
      groups.set(item.id, list)
      waiting.delete(item)
    }
    if (waiting.size) frame = requestAnimationFrame(flush)
    const controller = new AbortController()
    const active = new Set([...groups.values()].flat())
    for (const item of active)
      item.release = () => {
        active.delete(item)
        if (!active.size) controller.abort()
      }
    void write<{ thumbnails: Record<string, { url: string }> }>(
      tag,
      'gallery/images/thumbnails',
      'POST',
      { images: [...groups.keys()] },
      controller.signal,
    )
      .then(({ thumbnails }) => {
        for (const item of active) item.show(thumbnails[item.id]?.url ?? '')
      })
      .catch(() => {})
      .finally(() => {
        for (const item of active) item.release = undefined
      })
  }
  let observer: IntersectionObserver | undefined
  function observe(entries: IntersectionObserverEntry[]) {
    for (const e of entries) {
      const item = consumers.get(e.target)
      if (!item || !e.isIntersecting) continue
      observer?.unobserve(e.target)
      waiting.add(item)
    }
    if (waiting.size && !frame) frame = requestAnimationFrame(flush)
  }
  return (node: Element, item: Consumer) => {
    consumers.set(node, item)
    if (typeof IntersectionObserver === 'undefined') {
      waiting.add(item)
      if (!frame) frame = requestAnimationFrame(flush)
    } else {
      observer ??= new IntersectionObserver(observe)
      observer.observe(node)
    }
    return () => {
      observer?.unobserve(node)
      consumers.delete(node)
      waiting.delete(item)
      item.release?.()
      if (!consumers.size) {
        observer?.disconnect()
        cancelAnimationFrame(frame)
        frame = 0
      }
    }
  }
}

export function Cover({ id }: { id?: string }) {
  const ref = useRef<HTMLDivElement>(null)
  const { covers } = useAlbums()
  const [source, set] = useState<{ id: string; url: string; reader: typeof covers }>()
  useEffect(() => {
    if (!id) return
    return covers(ref.current!, { id, show: url => set({ id, url, reader: covers }) })
  }, [covers, id])
  const url = source?.reader === covers && source.id === id ? source.url : undefined
  return (
    <div ref={ref} className={style.cover}>
      {url ? <img src={url} alt="" onError={() => set(undefined)} /> : <ImagesSquareIcon size={30} />}
    </div>
  )
}
type Box =
  | { kind: 'create' | 'edit' | 'delete' | 'choose'; album?: Album; images?: string[] }
  | { kind: 'share'; source: Source; link?: LinkRecord }
function useModel(tag: string, locale: Locale, uid: number, revision: number) {
  const zh = locale === 'zh'
  const [albums, setAlbums] = useState<Album[]>([])
  const [loading, loadingAlbums] = useState(false)
  const [limit, setLimit] = useState<number>()
  const [box, open] = useState<Box>()
  const [error, fail] = useState('')
  const [busy, setBusy] = useState(false)
  const [change, reload] = useState(0)
  const toast = useToast()
  const album = albums.find(a => a.id === albumID())
  const picker = albums.find(a => a.id === picking())
  const refresh = () => reload(n => n + 1)
  useEffect(() => {
    if (!location.pathname.startsWith(albumsPath) && !picker && !picking() && box?.kind !== 'choose') return
    const c = new AbortController()
    loadingAlbums(true)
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
      .finally(() => {
        if (!c.signal.aborted) loadingAlbums(false)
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
      if (['add', 'remove', 'cover', 'delete', 'edit'].includes(action))
        toast.show({
          tone: 'success',
          message: (
            {
              add: zh ? '已加入相册' : 'Added to album',
              remove: zh ? '已移出相册，图库原图已保留' : 'Removed from album. Originals kept.',
              cover: zh ? '已设置封面' : 'Cover updated',
              delete: zh ? '已删除相册' : 'Album deleted',
              edit: zh ? '已保存相册' : 'Album saved',
            } as Record<string, string>
          )[action],
        })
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
    covers: useMemo(() => coverReader(tag), [tag, revision, change]),
    tag,
    zh,
    albums,
    setAlbums,
    loading,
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
            tone={del ? 'danger' : 'neutral'}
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
            <Textarea
              rows={3}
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
export function AlbumTools({ album: a, detail }: { album: Album; detail?: boolean }) {
  const { zh, open, share, busy } = useAlbums()
  const label = zh ? '相册操作' : 'Album actions'
  return (
    <Menu
      label={label}
      trigger={
        <IconButton disabled={busy} aria-label={label} title={label}>
          {detail ? <GearSixIcon /> : <DotsThreeIcon weight="bold" />}
        </IconButton>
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
      <MenuSeparator />
      <MenuItem
        label={zh ? '删除相册' : 'Delete album'}
        tone="danger"
        onClick={() => open({ kind: 'delete', album: a })}
      />
    </Menu>
  )
}
export function CollectionHome() {
  return location.pathname === sharesPath ? <Shares /> : <Albums />
}
function Albums() {
  const { zh, open, albums, limit, tag, loading, busy, setAlbums, refresh } = useAlbums()
  const [term, set] = useState('')
  const order = useAlbumOrder(zh, tag, albums, setAlbums, refresh)
  const { draft, drag } = order
  const shown =
    draft ?? albums.filter(a => (a.name + ' ' + a.description).toLowerCase().includes(term.toLowerCase()))
  return (
    <main data-workspace-design="" data-surface="canvas" className={style.page}>
      <PageHeader
        as="h1"
        title={zh ? '相册' : 'Albums'}
        count={limit && albums.length + ' / ' + limit}
        className={draft ? style.sortHeading : style.heading}
        actions={
          draft ? (
            order.actions
          ) : (
            <>
              <div className={style.search}>
                <SearchField
                  hideLabel
                  label={zh ? '搜索相册' : 'Search albums'}
                  placeholder={zh ? '搜索相册' : 'Search albums'}
                  clearLabel={zh ? '清除' : 'Clear'}
                  value={term}
                  onValueChange={set}
                />
              </div>
              {albums.length > 1 && order.begin(loading || busy || albums.length > (limit ?? 0))}
              <Button icon={<PlusIcon />} variant="primary" onClick={() => open({ kind: 'create' })}>
                {zh ? '新建相册' : 'New album'}
              </Button>
            </>
          )
        }
      />
      <div ref={order.grid} className={style.grid} data-ordering={!!draft}>
        {shown.map((a, i) => (
          <article
            className={style.card}
            key={a.id}
            data-position={i}
            data-dragging={drag?.from === i || undefined}
            data-insert={drag?.to === i ? (drag.from < i ? 'after' : 'before') : undefined}
          >
            <a
              href={draft ? undefined : albumURL(a.id)}
              aria-label={a.name}
              onClick={draft ? undefined : e => follow(e)}
              title={a.name}
            >
              <Cover id={a.cover} />
              <strong>{a.name}</strong>
              <small>
                {a.total} {zh ? '张' : a.total === 1 ? 'photo' : 'photos'}
                <time dateTime={a.updated_at}>
                  {new Date(a.updated_at).toLocaleDateString(zh ? 'zh-CN' : 'en', {
                    year: 'numeric',
                    month: 'short',
                    day: 'numeric',
                  })}
                </time>
                {a.shared && <LinkIcon size={15} aria-label={zh ? '已分享' : 'Shared'} />}
              </small>
            </a>
            {draft ? (
              order.controls(a, i)
            ) : (
              <div className={style.cardMenu}>
                <AlbumTools album={a} />
              </div>
            )}
          </article>
        ))}
      </div>
      {!shown.length &&
        (!limit ? (
          <LoadingState centered label={zh ? '正在加载' : 'Loading'} />
        ) : (
          <EmptyState
            icon={<ImagesSquareIcon />}
            title={
              term ? (zh ? '没有匹配的相册' : 'No matching albums') : zh ? '还没有相册' : 'No albums yet'
            }
          />
        ))}
    </main>
  )
}
export function PhotoTools({
  ids,
  member,
  position,
}: {
  ids: string[]
  member?: boolean
  position?: { earlier: boolean; later: boolean }
}) {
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
              {position && (
                <>
                  <MenuItem
                    disabled={!position.earlier}
                    label={zh ? '向前移动' : 'Move earlier'}
                    onClick={() => void apply('up', album, ids)}
                  />
                  <MenuItem
                    disabled={!position.later}
                    label={zh ? '向后移动' : 'Move later'}
                    onClick={() => void apply('down', album, ids)}
                  />
                </>
              )}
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
function AddFromLibrary({ id, zh }: { id: string; zh: boolean }) {
  return (
    <Button
      icon={<PlusIcon />}
      aria-label={zh ? '从图库添加' : 'Add from library'}
      onClick={() => location.assign(galleryPath + '?collect=' + id)}
    >
      {zh ? (
        '从图库添加'
      ) : (
        <>
          <span className={style.addLabel}>Add from library</span>
          <span className={style.shortLabel}>Library</span>
        </>
      )}
    </Button>
  )
}
export function EmptyAlbum({ album, upload }: { album: Album; upload: ReactNode }) {
  const { zh } = useAlbums()
  return (
    <EmptyState
      icon={<ImagesSquareIcon />}
      title={zh ? '相册中还没有图片' : 'This album is empty'}
      actions={
        <>
          <AddFromLibrary id={album.id} zh={zh} />
          {upload}
        </>
      }
    />
  )
}
export function AlbumHeader({ upload }: { upload: ReactNode }) {
  const { album, picker, zh, share } = useAlbums()
  const a = picker ?? album
  if (!a) return null
  const back = zh ? '返回相册' : 'Back to albums'
  const target = picker ? albumURL(a.id) : albumsPath
  const shareLabel = a.shared ? (zh ? '查看分享' : 'View links') : zh ? '创建分享' : 'Create link'
  return (
    <div className={style.detail}>
      <div className={style.identity}>
        <Tooltip label={back}>
          <IconButton aria-label={back} onClick={() => location.assign(target)}>
            <ArrowLeftIcon />
          </IconButton>
        </Tooltip>
        <PageHeader
          as={picker ? 'h2' : 'h1'}
          title={(picker ? (zh ? '添加至 ' : 'Adding to ') : '') + a.name}
          count={a.total}
          description={
            !picker && a.description ? (
              <span className={style.note} title={a.description}>
                {a.description}
              </span>
            ) : undefined
          }
        />
      </div>
      {picker ? (
        <Button variant="secondary" onClick={() => location.assign(target)}>
          {zh ? '完成' : 'Done'}
        </Button>
      ) : (
        <div className={style.albumActions} role="group" aria-label={zh ? '相册工具' : 'Album tools'}>
          <AddFromLibrary id={a.id} zh={zh} />
          {upload}
          <Tooltip label={shareLabel}>
            <IconButton
              aria-label={shareLabel}
              onClick={() =>
                a.shared
                  ? location.assign(sharesPath + '?target=' + a.id)
                  : share({ kind: 'album', target: a.id })
              }
            >
              <LinkIcon />
            </IconButton>
          </Tooltip>
          <AlbumTools album={a} detail />
        </div>
      )}
    </div>
  )
}
