import { useId, useState } from 'react'
import { Dialog, ConfirmDialog } from '../../../ui/floating/Dialog'
import { Button } from '../../../ui/actions/Actions'
import { InlineNotice } from '../../../ui/feedback/InlineNotice'
import { FolderPicker } from './FolderPicker'
import { galleryText } from './gallery-text'
import { root } from './folders'
import { messageFor, type FolderProps } from './FolderActions'
import styles from './Folders.module.scss'

export function FolderDialog({ gallery, locale }: FolderProps) {
  const { action, saving, tree, error } = gallery
  const text = galleryText[locale]
  const [value, setValue] = useState(action && 'folder' in action ? (action.folder.parent_id ?? root) : root)
  const id = useId()
  if (!action || 'place' in action) return null
  const { kind, folder } = action
  const message = messageFor(error, locale)
  const close = () => gallery.open()
  const common = {
    open: true,
    onOpenChange: (open: boolean) => {
      if (!open && !saving) close()
    },
    finalFocus: () => document.querySelector<HTMLElement>('main h1'),
    title: text[kind] + ' · ' + folder.name,
  }
  if (kind === 'delete') {
    const descendants = tree.descendants(folder.id)
    return (
      <ConfirmDialog
        {...common}
        danger
        disablePointerDismissal
        description={text.remove}
        cancelLabel={text.cancel}
        confirmLabel={text.delete}
        pending={saving}
        error={message}
        onConfirm={() => void gallery.save(value)}
      >
        {!!descendants.length && (
          <>
            <p>
              {text.children} ({descendants.length})
            </p>
            <ul className={styles.affected}>
              {descendants.map(row => (
                <li key={row.id}>{row.name}</li>
              ))}
            </ul>
          </>
        )}
      </ConfirmDialog>
    )
  }
  const allowed = tree.destinations(folder)
  return (
    <Dialog
      {...common}
      closeLabel={saving ? undefined : locale === 'zh' ? '关闭' : 'Close'}
      footer={
        <>
          <Button variant="ghost" onClick={close} disabled={saving}>
            {text.cancel}
          </Button>
          <Button variant="primary" type="submit" form={id} loading={saving} disabled={!allowed(value)}>
            {text.move}
          </Button>
        </>
      }
    >
      <form
        id={id}
        onSubmit={event => {
          event.preventDefault()
          if (!saving && allowed(value)) void gallery.save(value)
        }}
      >
        <FolderPicker
          locale={locale}
          tree={tree}
          value={value}
          onChange={setValue}
          disabled={saving}
          allowed={allowed}
        />
        {message && (
          <InlineNotice live="assertive" tone="error">
            {message}
          </InlineNotice>
        )}
      </form>
    </Dialog>
  )
}
