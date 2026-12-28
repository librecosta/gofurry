import { Removal } from '../../resources/Removal'
import { ExportDialog } from '../../resources/ExportDialog'
import { useId, useState } from 'react'
import { Dialog } from '../../../ui/floating/Dialog'
import { Button } from '../../../ui/actions/Actions'
import { InlineNotice } from '../../../ui/feedback/InlineNotice'
import { FolderPicker } from './FolderPicker'
import { galleryText } from './gallery-text'
import { root } from './folders'
import { messageFor, type FolderProps } from './FolderActions'
import { DataList, DataRow } from '../../../ui/display/DataRow'
import { properties } from './order'
import { summaryText } from '../statistics'
import styles from './Folders.module.scss'

export function FolderDialog({ gallery, locale, refresh }: FolderProps & { refresh: () => void }) {
  const { action, saving, tree, error } = gallery
  const text = galleryText[locale]
  const [value, setValue] = useState(action && 'folder' in action ? (action.folder.parent_id ?? root) : root)
  const id = useId()
  if (!action || 'place' in action) return null
  const { kind, folder } = action
  if (kind === 'export')
    return (
      <ExportDialog
        locale={locale}
        tag={gallery.tag!}
        source={{ scope: 'selected', folder_ids: [folder.id] }}
        close={() => gallery.open()}
      />
    )
  if (kind === 'delete' || kind === 'destroy')
    return (
      <Removal
        tag={gallery.tag!}
        locale={locale}
        targets={{ folder_ids: [folder.id] }}
        action={kind === 'delete' ? 'trash' : 'destroy'}
        childrenNames={tree.descendants(folder.id).map(r => r.name)}
        name={folder.name}
        close={() => gallery.open()}
        refresh={undo => {
          gallery.afterRemoval(folder, undo)
          refresh()
        }}
      />
    )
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
  if (kind === 'properties') {
    const usage = gallery.usage && properties(tree, gallery.usage, folder.id)
    return (
      <Dialog {...common} title={text.properties} closeLabel={locale === 'zh' ? '关闭' : 'Close'}>
        <DataList className={styles.properties}>
          <DataRow label={locale === 'zh' ? '文件夹名称' : 'Name'}>{folder.name}</DataRow>
          {folder.id !== root && (
            <DataRow label={text.location}>
              {[text.root, ...tree.ancestors(folder.parent_id).map(item => item.name)].join(' / ')}
            </DataRow>
          )}
          {usage ? (
            <>
              <DataRow label={text.direct}>{summaryText(usage.direct, locale)}</DataRow>
              <DataRow label={text.subfolders}>
                {new Intl.NumberFormat(locale).format(usage.children)}
              </DataRow>
              {usage.children > 0 && (
                <DataRow label={text.recursive}>{summaryText(usage.total, locale)}</DataRow>
              )}
            </>
          ) : (
            <DataRow label={text.direct}>{text.unavailable}</DataRow>
          )}
        </DataList>
      </Dialog>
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
