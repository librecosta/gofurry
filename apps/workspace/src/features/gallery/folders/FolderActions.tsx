import { useRef, useState, type MouseEvent, type ReactNode } from 'react'
import { Dialog } from '@base-ui/react/dialog'
import { DotsThreeIcon } from '@phosphor-icons/react/dist/csr/DotsThree'
import { IconButton } from '../../../ui/actions/Actions'
import { Menu, MenuItem, MenuLinkItem, MenuSeparator } from '../../../ui/floating/Menu'
import type { Locale } from '../../../i18n/preferences'
import { imageText } from '../images/image-text'
import { FolderPicker } from './FolderPicker'
import { InlineRename } from './InlineRename'
import { path, root, type Folder, type GalleryState, type Place } from './folders'
import { galleryText } from './gallery-text'

export type FolderProps = { gallery: GalleryState; locale: Locale; close?: () => void }

export function link({ gallery, close }: FolderProps, id: string | null) {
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

export function NameEditor({ gallery, locale, restoreFocus }: FolderProps & { restoreFocus?: () => void }) {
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
        requestAnimationFrame(
          restoreFocus ??
            (() => document.querySelector<HTMLElement>('main h1')?.focus({ preventScroll: true })),
        )
      }}
      onSave={save}
    />
  )
}

export function commands(props: FolderProps, place: Place, folder?: Folder) {
  const { gallery, locale, close } = props
  const text = galleryText[locale]
  const tree = place === 'tree' || place === 'drawer'
  const disabled = gallery.saving
  return {
    label: text.actions + ' ' + (folder?.name ?? text.root),
    children: (
      <>
        {place !== 'heading' && <MenuLinkItem label={text.enter} {...link(props, folder?.id ?? root)} />}
        {tree && (
          <MenuItem
            label={text.createChild}
            disabled={disabled}
            onClick={() => gallery.open({ kind: 'create', parent: folder?.id ?? null, place })}
          />
        )}
        {folder && (
          <>
            <MenuItem
              label={text.rename}
              disabled={disabled}
              shortcut={tree ? 'F2' : undefined}
              onClick={() => gallery.open({ kind: 'rename', folder, place })}
            />
            <MenuItem
              label={text.move}
              disabled={disabled}
              onClick={() => {
                close?.()
                gallery.open({ kind: 'move', folder })
              }}
            />
            <MenuSeparator />
            <MenuItem
              label={text.delete}
              tone="danger"
              disabled={disabled}
              onClick={() => {
                close?.()
                gallery.open({ kind: 'delete', folder })
              }}
            />
          </>
        )}
      </>
    ),
  }
}

export function FolderMenu({
  label,
  children,
  disabled,
}: {
  label: string
  children: ReactNode
  disabled: boolean
}) {
  const trigger = useRef<HTMLButtonElement>(null)
  return (
    <Menu
      align="end"
      finalFocus={() => trigger.current ?? false}
      label={label}
      trigger={
        <IconButton ref={trigger} size="sm" disabled={disabled} aria-label={label}>
          <DotsThreeIcon />
        </IconButton>
      }
    >
      {children}
    </Menu>
  )
}

export function FolderDialog({ gallery, locale }: FolderProps) {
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
        <Dialog.Popup className="editor" finalFocus={() => document.querySelector<HTMLElement>('main h1')}>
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
