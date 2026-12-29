import { FolderTools } from '../../collections/Collections'
import { ShieldIcon } from '@phosphor-icons/react/dist/csr/Shield'
import { retention } from '../protection'
import { useRef, type MouseEvent, type ReactNode } from 'react'
import { DotsThreeIcon } from '@phosphor-icons/react/dist/csr/DotsThree'
import { IconButton } from '../../../ui/actions/Actions'
import { Menu, MenuItem, MenuLinkItem, MenuSeparator } from '../../../ui/floating/Menu'
import type { Locale } from '../../../i18n/preferences'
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

export function messageFor(error: string, locale: Locale) {
  const text = galleryText[locale]
  if (!error) return ''
  return Object.prototype.hasOwnProperty.call(text, error)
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
  const step = (offset: number) => {
    if (!folder || gallery.sort !== 'custom') return null
    const anchor = gallery.tree.neighbor(folder, offset)
    return (
      <MenuItem
        label={offset < 0 ? text.up : text.down}
        disabled={disabled || !anchor}
        onClick={() => {
          if (!anchor) return
          const move = gallery.tree.plan(folder)(anchor.id, offset < 0 ? 'before' : 'after')
          if (move && move !== 'same') void gallery.moveFolder(folder, move)
        }}
      />
    )
  }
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
            {step(-1)}
            {step(1)}
            <FolderTools id={folder.id} />
            <MenuItem
              label={locale === 'zh' ? '导出文件夹' : 'Export folder'}
              disabled={disabled}
              onClick={() => {
                close?.()
                gallery.open({ kind: 'export', folder })
              }}
            />
            <MenuSeparator />
            <MenuItem
              label={retention[locale].folder}
              disabled={disabled}
              icon={<ShieldIcon />}
              onClick={() => void gallery.protect(true, [], [folder.id])}
            />
            <MenuItem
              label={retention[locale].unfolder}
              disabled={disabled}
              onClick={() => void gallery.protect(false, [], [folder.id])}
            />
          </>
        )}
        <MenuItem
          label={text.properties}
          disabled={disabled}
          onClick={() => {
            close?.()
            gallery.open({
              kind: 'properties',
              folder: folder ?? { name: text.root, id: root, parent_id: null },
            })
          }}
        />
        {folder && (
          <>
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
