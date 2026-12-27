import { useRef, useState, type MouseEvent } from 'react'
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
import { MenuItem, MenuPopup } from '../../ui/components/Menu'
import { FolderPicker } from './folders/FolderPicker'
import { InlineRename } from './folders/InlineRename'
import { path, root, type Folder, type GalleryState, type Place } from './folders/folders'
import { Prints } from '../../ui/prints'
import { Uploads, type useUploads } from './uploads/uploads'
import { ImageLinks } from './images/images'
import { Images } from './images/images-grid'
import { imageText } from './images/image-text'
import { useFolderDrag } from './Drag'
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

function messageFor(error: string, locale: Locale) {
  const text = galleryText[locale]
  if (!error) return ''
  return error === 'folder_not_empty'
    ? imageText[locale].notEmpty
    : Object.prototype.hasOwnProperty.call(text, error)
      ? text[error as keyof typeof text]
      : text.unavailable
}

function NameEditor({ gallery, locale }: Props) {
  const { action, saving, save, error } = gallery
  if (!action || !('place' in action)) return null
  return (
    <InlineRename
      locale={locale}
      name={action.kind === 'rename' ? action.folder.name : undefined}
      saving={saving}
      error={messageFor(error, locale)}
      onCancel={restore => {
        gallery.open()
        if (!restore) return
        const target =
          action.place === 'drawer'
            ? '[data-workspace-drawer] .new-folder'
            : action.place === 'tree'
              ? 'aside .new-folder'
              : '.heading h1'
        requestAnimationFrame(() => document.querySelector<HTMLElement>(target)?.focus({ preventScroll: true }))
      }}
      onSave={save}
    />
  )
}

function Actions({ gallery, locale, folder, close, place }: Props & { folder: Folder; place: Place }) {
  const text = galleryText[locale]
  const trigger = useRef<HTMLButtonElement>(null)
  return (
    <Menu.Root>
      <Menu.Trigger ref={trigger} aria-label={text.actions + ' ' + folder.name} disabled={gallery.saving}>
        <DotsThreeIcon weight="bold" />
      </Menu.Trigger>
      {/* When an editor replaces this button, never restore focus to an older drawer trigger. */}
      <MenuPopup label={text.actions} finalFocus={() => trigger.current ?? false}>
        {(['rename', 'move', 'delete'] as const).map(kind => (
          <MenuItem
            key={kind}
            data-danger={kind === 'delete'}
            onClick={() => {
              if (kind === 'rename') gallery.open({ kind, folder, place })
              else {
                close?.()
                gallery.open({ kind, folder })
              }
            }}
          >
            {text[kind]}
          </MenuItem>
        ))}
      </MenuPopup>
    </Menu.Root>
  )
}

function Branch(props: Props & { folder: Folder; depth: number }) {
  const { gallery, locale, folder, depth } = props
  const drag = useFolderDrag(folder)
  const children = gallery.tree.children.get(folder.id)
  const expanded = gallery.expanded.has(folder.id)
  const { action } = gallery
  const place = props.close ? 'drawer' : 'tree'
  const editing = action?.kind === 'rename' && action.place === place && action.folder.id === folder.id
  const text = galleryText[locale]
  return (
    <li>
      {editing ? (
        <NameEditor {...props} />
      ) : (
        <div className="branch" data-directory={folder.id} style={{ paddingInlineStart: Math.min(depth * 12, 68) }}>
          {children ? (
            <button
              aria-label={(expanded ? text.collapse : text.expand) + ' ' + folder.name}
              aria-expanded={expanded}
              onClick={() => gallery.toggle(folder.id)}
            >
              <CaretRightIcon />
            </button>
          ) : (
            <span />
          )}
          <a
            {...link(props, folder.id)}
            {...drag}
            aria-current={gallery.current === folder.id ? 'page' : undefined}
            title={folder.name}
          >
            <FolderIcon weight="duotone" />
            <bdi>{folder.name}</bdi>
          </a>
          <Actions {...props} place={place} />
        </div>
      )}
      {action?.kind === 'create' && action.place === place && action.parent === folder.id && (
        <NameEditor {...props} />
      )}
      {expanded && children && (
        <ul>
          {children.map(child => (
            <Branch {...props} key={child.id} folder={child} depth={depth + 1} />
          ))}
        </ul>
      )}
    </li>
  )
}

function NewFolder({ gallery, locale, close, compact }: Props & { compact?: boolean }) {
  const label = galleryText[locale].create
  return (
    <button
      className="new-folder"
      title={label}
      aria-label={label}
      disabled={!gallery.loaded || gallery.saving}
      onClick={() =>
        gallery.open({
          kind: 'create',
          parent: gallery.folder?.id ?? null,
          place: compact ? (close ? 'drawer' : 'tree') : 'cards',
        })
      }
    >
      <FolderPlusIcon />
      {!compact && label}
    </button>
  )
}

export function Library(props: Props & { compact: boolean; expand?: () => void }) {
  const { gallery, locale, compact, expand } = props
  if (compact)
    return <GalleryRail locale={locale} inFolder={gallery.current !== null} all={link(props, null)} expand={expand} />
  const text = galleryText[locale]
  const { action } = gallery
  const creating = action?.kind === 'create' && action.place === (props.close ? 'drawer' : 'tree') && !action.parent
  return (
    <nav aria-label={copy[locale].gallery} className="library">
      <a {...link(props, null)} aria-current={gallery.current === null ? 'page' : undefined}>
        <ImagesSquareIcon weight="duotone" />
        {text.all}
      </a>
      <div className="library-title">
        {text.folders}
        <NewFolder {...props} compact />
      </div>
      <a
        {...link(props, root)}
        data-directory={root}
        draggable={false}
        aria-current={gallery.current === root ? 'page' : undefined}
      >
        <FolderIcon weight="duotone" />
        {text.root}
      </a>
      {creating && <NameEditor {...props} />}
      <ul>
        {gallery.tree.children.get(root)?.map(folder => (
          <Branch {...props} folder={folder} key={folder.id} depth={0} />
        ))}
      </ul>
    </nav>
  )
}

function Editor({ gallery, locale }: Props) {
  const { action, saving, tree, error } = gallery
  const text = galleryText[locale]
  const [value, setValue] = useState(action && 'folder' in action ? (action.folder.parent_id ?? root) : root)
  if (!action || 'place' in action) return null
  const { kind, folder: target } = action
  const affected = tree.descendants(target.id)
  const allowed = tree.destinations(target)
  const message = messageFor(error, locale)
  return (
    <Dialog.Root
      open
      onOpenChange={open => {
        if (!open) gallery.open()
      }}
    >
      <Dialog.Portal>
        <Dialog.Backdrop className="backdrop" />
        <Dialog.Popup className="editor" finalFocus={() => document.querySelector<HTMLElement>('.heading h1')}>
          <Dialog.Title>{text[kind]}</Dialog.Title>
          <Dialog.Description>
            <bdi>{target.name}</bdi>
            {kind === 'delete' && (
              <>
                <br />
                {text.remove}
              </>
            )}
          </Dialog.Description>
          <form
            onSubmit={event => {
              event.preventDefault()
              if (kind === 'delete' || allowed(value)) void gallery.save(value)
            }}
          >
            {kind === 'move' && (
              <FolderPicker
                locale={locale}
                tree={tree}
                value={value}
                onChange={setValue}
                allowed={allowed}
                disabled={saving}
              />
            )}
            {kind === 'delete' && affected.length > 0 && (
              <>
                <p>
                  {text.children} ({affected.length})
                </p>
                <ul>
                  {affected.map(row => (
                    <li key={row.id}>
                      <bdi>{row.name}</bdi>
                    </li>
                  ))}
                </ul>
              </>
            )}
            {error && <p role="alert">{message}</p>}
            <footer>
              <Dialog.Close disabled={saving}>{text.cancel}</Dialog.Close>
              <button
                type="submit"
                disabled={saving || (kind === 'move' && !allowed(value))}
                data-danger={kind === 'delete'}
              >
                {text[kind]}
              </button>
            </footer>
          </form>
        </Dialog.Popup>
      </Dialog.Portal>
    </Dialog.Root>
  )
}

function FolderCard(props: Props & { folder: Folder }) {
  const { folder } = props
  const drag = useFolderDrag(folder)
  return (
    <>
      <a {...link(props, folder.id)} {...drag} title={folder.name}>
        <FolderIcon weight="duotone" />
        <bdi>{folder.name}</bdi>
      </a>
      <Actions {...props} place="cards" />
    </>
  )
}

export function Gallery(props: Props & { queue: ReturnType<typeof useUploads>; error: string }) {
  const { gallery, locale } = props
  const { queue } = props
  const links = useRef<ImageLinks | null>(null)
  links.current ??= new ImageLinks()
  const { current, folder, crumbs, loaded, failed, tree, action } = gallery
  const creating = action?.kind === 'create' && action.place === 'cards'
  const editing = action?.kind === 'rename' ? action : undefined
  const text = galleryText[locale]
  const labels = copy[locale]
  const children = current ? tree.children.get(current) : undefined
  return (
    <>
      <main className="gallery">
        {folder && (
          <nav className="crumbs" aria-label={text.breadcrumbs}>
            <a {...link(props, root)} data-directory={root} draggable={false}>
              {text.root}
            </a>
            {crumbs.map(item => (
              <span key={item.id}>
                <CaretRightIcon />
                <a
                  {...link(props, item.id)}
                  data-directory={item.id}
                  draggable={false}
                  aria-current={item === folder ? 'page' : undefined}
                >
                  {item.name}
                </a>
              </span>
            ))}
          </nav>
        )}
        <div className="heading">
          {editing?.place === 'heading' ? (
            <NameEditor {...props} />
          ) : (
            <>
              <h1 tabIndex={-1}>{current === null || !loaded ? labels.gallery : (folder?.name ?? text.root)}</h1>
              {folder ? (
                <Actions {...props} place="heading" folder={folder} />
              ) : (
                <span>
                  <LockSimpleIcon />
                  {labels.private}
                </span>
              )}
            </>
          )}
          <NewFolder {...props} />
        </div>
        {queue && <Uploads queue={queue} gallery={gallery} locale={locale} />}
        {props.error && <p role="alert">{props.error}</p>}
        {gallery.missing && loaded && <p role="status">{text.folder_not_found}</p>}
        {failed ? (
          <div className="message" role="status">
            <p>{text.failed}</p>
            <button onClick={gallery.load}>{text.retry}</button>
          </div>
        ) : !loaded ? (
          <p className="message" role="status">
            {text.loading}
          </p>
        ) : (
          <>
            {creating || children?.length ? (
              <ul className="cards">
                {creating && (
                  <li>
                    <NameEditor {...props} />
                  </li>
                )}
                {children?.map(child => (
                  <li key={child.id} data-directory={child.id}>
                    {editing?.place === 'cards' && editing.folder.id === child.id ? (
                      <NameEditor {...props} />
                    ) : (
                      <FolderCard {...props} folder={child} />
                    )}
                  </li>
                ))}
              </ul>
            ) : null}
            <Images
              key={current ?? 'all'}
              gallery={gallery}
              locale={locale}
              links={links.current}
              revision={queue?.completed ?? 0}
              refresh={() => void queue?.refresh()}
            >
              {children?.length ? null : current === null ? (
                <div className="message">
                  <Prints />
                  <h2>{labels.empty}</h2>
                  <p>{labels.hint}</p>
                </div>
              ) : (
                <div className="message">
                  <FolderIcon weight="duotone" />
                  <h2>{folder ? text.empty : text.emptyRoot}</h2>
                </div>
              )}
            </Images>
          </>
        )}
      </main>
      {action && !('place' in action) && <Editor {...props} />}
    </>
  )
}
