import { useRef, type MouseEvent } from 'react'
import { Dialog } from '@base-ui/react/dialog'
import { Menu } from '@base-ui/react/menu'
import { CaretRightIcon } from '@phosphor-icons/react/dist/csr/CaretRight'
import { DotsThreeIcon } from '@phosphor-icons/react/dist/csr/DotsThree'
import { FolderIcon } from '@phosphor-icons/react/dist/csr/Folder'
import { FolderPlusIcon } from '@phosphor-icons/react/dist/csr/FolderPlus'
import { ImagesSquareIcon } from '@phosphor-icons/react/dist/csr/ImagesSquare'
import { LockSimpleIcon } from '@phosphor-icons/react/dist/csr/LockSimple'
import { copy, type Locale } from '../../i18n/preferences'
import { galleryText } from './folders/gallery-text'
import { path, root, type Folder, type GalleryState } from './folders/folders'
import { Prints } from '../../ui/prints'
import { Uploads, type useUploads } from './uploads/uploads'
import { ImageLinks } from './images/images'
import { Images } from './images/images-grid'
import { imageText } from './images/image-text'
import { GalleryRail } from './GalleryRail'
import './gallery.scss'

type Props = { gallery: GalleryState; locale: Locale; close?: () => void }

function link({ gallery, close }: Props, id: string | null) {
  return {
    href: path(id),
    onClick(event: MouseEvent<HTMLAnchorElement>) {
      if (event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return
      event.preventDefault()
      gallery.navigate(id)
      close?.()
    },
  }
}

function Actions({ gallery, locale, folder, close }: Props & { folder: Folder }) {
  const text = galleryText[locale]
  return <Menu.Root>
    <Menu.Trigger aria-label={text.actions + ' ' + folder.name} disabled={gallery.saving}>
      <DotsThreeIcon weight="bold" />
    </Menu.Trigger>
    <Menu.Portal>
      <Menu.Positioner className="positioner" sideOffset={4} align="end" collisionPadding={8}>
        <Menu.Popup className="popup" aria-label={text.actions}>
          {(['rename', 'move', 'delete'] as const).map(kind =>
            <Menu.Item key={kind} className="item" data-danger={kind === 'delete'} onClick={() => {
              close?.()
              gallery.open({ kind, folder })
            }}>{text[kind]}</Menu.Item>)}
        </Menu.Popup>
      </Menu.Positioner>
    </Menu.Portal>
  </Menu.Root>
}

function Branch(props: Props & { folder: Folder; depth: number }) {
  const { gallery, locale, folder, depth } = props
  const children = gallery.tree.children.get(folder.id)
  const expanded = gallery.expanded.has(folder.id)
  const text = galleryText[locale]
  return <li>
    <div className="branch" style={{ paddingInlineStart: Math.min(depth * 12, 68) }}>
      {children ? <button aria-label={(expanded ? text.collapse : text.expand) + ' ' + folder.name}
        aria-expanded={expanded} onClick={() => gallery.toggle(folder.id)}>
        <CaretRightIcon />
      </button> : <span />}
      <a {...link(props, folder.id)} aria-current={gallery.current === folder.id ? 'page' : undefined} title={folder.name}>
        <FolderIcon weight="duotone" /><bdi>{folder.name}</bdi>
      </a>
      <Actions {...props} />
    </div>
    {expanded && children && <ul>{children.map(child =>
      <Branch {...props} key={child.id} folder={child} depth={depth + 1} />)}</ul>}
  </li>
}

function NewFolder({ gallery, locale, close, compact }: Props & { compact?: boolean }) {
  const label = galleryText[locale].create
  return <button className="new-folder" title={label} aria-label={label} disabled={!gallery.loaded || gallery.saving}
    onClick={() => { close?.(); gallery.open({ kind: 'create' }) }}>
    <FolderPlusIcon />{!compact && label}
  </button>
}

export function Library(props: Props & { compact: boolean; expand?: () => void }) {
  const { gallery, locale, compact, expand } = props
  if (compact) return <GalleryRail locale={locale} inFolder={gallery.current !== null} all={link(props, null)} expand={expand} />
  const text = galleryText[locale]
  return <nav aria-label={copy[locale].gallery} className="library">
    <a {...link(props, null)} aria-current={gallery.current === null ? 'page' : undefined}>
      <ImagesSquareIcon weight="duotone" />{text.all}
    </a>
    <div className="library-title">{text.folders}<NewFolder {...props} compact /></div>
    <a {...link(props, root)} aria-current={gallery.current === root ? 'page' : undefined}>
      <FolderIcon weight="duotone" />{text.root}
    </a>
    <ul>{gallery.tree.children.get(root)?.map(folder =>
      <Branch {...props} folder={folder} key={folder.id} depth={0} />)}</ul>
  </nav>
}

function Editor({ gallery, locale }: Props) {
  const { action, saving, tree, error } = gallery
  const text = galleryText[locale]
  const input = useRef<HTMLInputElement>(null)
  if (!action) return null
  const { kind } = action
  const target = action.kind === 'create' ? undefined : action.folder
  const affected = target ? tree.descendants(target.id) : []
  const excluded = new Set([target, ...affected])
  const confirm = kind === 'create' ? text.confirm : kind === 'rename' ? text.save : text[kind]
  const message = error === 'folder_not_empty' ? imageText[locale].notEmpty : Object.prototype.hasOwnProperty.call(text, error) ? text[error as keyof typeof text] : text.unavailable
  return <Dialog.Root open onOpenChange={open => { if (!open) gallery.open() }}>
    <Dialog.Portal>
      <Dialog.Backdrop className="backdrop" />
      <Dialog.Popup className="editor" initialFocus={kind === 'create' || kind === 'rename' ? input : undefined}
        finalFocus={() => document.querySelector<HTMLElement>('.heading h1')}>
        <Dialog.Title>{text[kind]}</Dialog.Title>
        <Dialog.Description>
          <bdi>{target?.name ?? gallery.folder?.name ?? text.root}</bdi>
          {kind === 'delete' && <><br />{text.remove}</>}
        </Dialog.Description>
        <form onSubmit={event => {
          event.preventDefault()
          void gallery.save(String(new FormData(event.currentTarget).get('value') ?? ''))
        }}>
          {(kind === 'create' || kind === 'rename') && <label>{text.newName}
            <input ref={input} autoComplete="off" name="value" required defaultValue={target?.name} disabled={saving} />
          </label>}
          {kind === 'move' && <label>{text.destination}
            <select name="value" defaultValue={target?.parent_id ?? root} disabled={saving}>
              <option value={root}>{text.root}</option>
              {tree.descendants(root).filter(row => !excluded.has(row)).map(row =>
                <option key={row.id} value={row.id}>{tree.ancestors(row.id).map(item => item.name).join(' / ')}</option>)}
            </select>
          </label>}
          {kind === 'delete' && affected.length > 0 && <>
            <p>{text.children} ({affected.length})</p>
            <ul>{affected.map(row => <li key={row.id}><bdi>{row.name}</bdi></li>)}</ul>
          </>}
          {error && <p role="alert">{message}</p>}
          <footer>
            <Dialog.Close disabled={saving}>{text.cancel}</Dialog.Close>
            <button type="submit" disabled={saving} data-danger={kind === 'delete'}>{confirm}</button>
          </footer>
        </form>
      </Dialog.Popup>
    </Dialog.Portal>
  </Dialog.Root>
}

export function Gallery(props: Props & { queue: ReturnType<typeof useUploads> }) {
  const { gallery, locale } = props
  const { queue } = props
  const links = useRef<ImageLinks | null>(null)
  links.current ??= new ImageLinks()
  const { current, folder, crumbs, loaded, failed, tree } = gallery
  const text = galleryText[locale]
  const labels = copy[locale]
  const children = current ? tree.children.get(current) : undefined
  return <>
    <main className="gallery">
      {folder && <nav className="crumbs" aria-label={text.breadcrumbs}>
        <a {...link(props, root)}>{text.root}</a>
        {crumbs.map(item => <span key={item.id}>
          <CaretRightIcon /><a {...link(props, item.id)} aria-current={item === folder ? 'page' : undefined}>{item.name}</a>
        </span>)}
      </nav>}
      <div className="heading">
        <h1 tabIndex={-1}>{current === null || !loaded ? labels.gallery : folder?.name ?? text.root}</h1>
        {folder ? <Actions {...props} folder={folder} /> : <span><LockSimpleIcon />{labels.private}</span>}
        <NewFolder {...props} />
      </div>
      {queue && <Uploads queue={queue} gallery={gallery} locale={locale} />}
      {gallery.missing && loaded && <p role="status">{text.folder_not_found}</p>}
      {failed ? <div className="message" role="status"><p>{text.failed}</p><button onClick={gallery.load}>{text.retry}</button></div>
        : !loaded ? <p className="message" role="status">{text.loading}</p>
        : <>
        {children?.length ? <ul className="cards">{children.map(child =>
          <li key={child.id}>
            <a {...link(props, child.id)} title={child.name}><FolderIcon weight="duotone" /><bdi>{child.name}</bdi></a>
            <Actions {...props} folder={child} />
          </li>)}</ul>
        : null}
        <Images key={current ?? 'all'} gallery={gallery} locale={locale} links={links.current}
          revision={queue?.completed ?? 0} refresh={() => void queue?.refresh()}>
          {children?.length ? null : current === null ?
            <div className="message"><Prints /><h2>{labels.empty}</h2><p>{labels.hint}</p></div> :
            <div className="message"><FolderIcon weight="duotone" /><h2>{folder ? text.empty : text.emptyRoot}</h2></div>}
        </Images>
        </>}
    </main>
    <Editor {...props} />
  </>
}
