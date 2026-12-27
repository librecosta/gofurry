import { useRef, useState } from 'react'
import { Dialog } from '@base-ui/react/dialog'
import { TagIcon } from '@phosphor-icons/react/dist/csr/Tag'
import { CheckSquareIcon } from '@phosphor-icons/react/dist/csr/CheckSquare'
import { XIcon } from '@phosphor-icons/react/dist/csr/X'
import { DotsThreeIcon } from '@phosphor-icons/react/dist/csr/DotsThree'
import { SortAscendingIcon } from '@phosphor-icons/react/dist/csr/SortAscending'
import { Button, IconButton, type IconButtonProps } from '../../../ui/actions/Actions'
import { Toolbar, ToolbarGroup } from '../../../ui/components/PageHeader'
import { SearchField } from '../../../ui/fields/SearchField'
import { Menu, MenuItem, MenuRadioGroup, MenuRadioItem } from '../../../ui/floating/Menu'
import { Tooltip } from '../../../ui/floating/Tooltip'
import { activeFilters, FilterChips, FilterPanel } from './Filters'
import styles from './Tools.module.scss'
import { FolderPicker } from '../folders/FolderPicker'
import { root } from '../folders/folders'
import { galleryText } from '../folders/gallery-text'
import { organizeText } from './organize-text'
import { sorts, problem } from './organize'
import { TagPicker, Failure, type ToolProps } from './tags'
import { bytes } from '../uploads/bytes'
import type { Picture } from '../images/images'

const operations = ['add_tags', 'remove_tags', 'move', 'delete'] as const
type Operation = (typeof operations)[number]
type Panel = { kind: 'manage' } | { kind: Operation; rows: Picture[] }

function Batch(
  props: ToolProps & {
    panel: { kind: Operation; rows: Picture[] }
    close: () => void
    lock: (v: boolean) => void
    busy: boolean
  },
) {
  const {
    collection,
    locale,
    close,
    busy,
    lock,
    panel: { kind, rows },
  } = props
  const { gallery } = collection
  const text = organizeText[locale],
    labels = galleryText[locale]
  const [folder, setFolder] = useState(rows[0].folder_id ?? root)
  const allowed = (id: string) => rows.some(row => (row.folder_id ?? root) !== id)
  const [tags, setTags] = useState<string[]>([])
  const [error, setError] = useState('')
  const tagging = kind === 'add_tags' || kind === 'remove_tags'
  async function submit() {
    if (busy || (kind === 'move' && !allowed(folder))) return
    lock(true)
    const ids = rows.map(row => row.id)
    try {
      if (kind === 'move') await collection.moveImages(rows, folder === root ? null : folder, true)
      else
        await collection.update(
          'batch',
          'POST',
          {
            action: kind,
            image_ids: ids,
            expected_updated_at: Object.fromEntries(rows.map(row => [row.id, row.updated_at])),
            ...(tagging ? { tag_ids: tags } : {}),
          },
          kind === 'delete' ? ids : [],
        )
      close()
    } catch (reason) {
      if (!gallery.sessionChanged(reason)) setError(problem(reason, locale))
    } finally {
      lock(false)
    }
  }
  return (
    <form
      onSubmit={e => {
        e.preventDefault()
        void submit()
      }}
    >
      <Dialog.Description>
        {kind === 'delete'
          ? text.deleteCount(rows.length) +
            ' · ' +
            bytes(
              rows.reduce((sum, row) => sum + row.bytes, 0),
              locale,
            )
          : text.count(rows.length)}
      </Dialog.Description>
      {kind === 'move' && (
        <FolderPicker
          locale={locale}
          tree={gallery.tree}
          value={folder}
          onChange={setFolder}
          allowed={allowed}
          disabled={busy}
        />
      )}
      {tagging && <TagPicker {...props} ids={tags} change={setTags} create={kind === 'add_tags'} />}
      <Failure {...props} error={error} />
      <footer>
        <Dialog.Close disabled={busy}>{labels.cancel}</Dialog.Close>
        <button
          type="submit"
          disabled={busy || (kind === 'move' && !allowed(folder)) || (tagging && !tags.length)}
          data-danger={kind === 'delete'}
        >
          {tagging ? text[kind] : labels[kind]}
        </button>
      </footer>
    </form>
  )
}

function ToolIcon(props: IconButtonProps) {
  return (
    <Tooltip label={props['aria-label']}>
      <IconButton {...props} />
    </Tooltip>
  )
}

export function Tools({ width, ...props }: ToolProps & { width: number }) {
  const { collection, locale } = props
  const { term, setTerm, sort, setSort, selection, page } = collection
  const text = organizeText[locale],
    labels = galleryText[locale]
  const [panel, open] = useState<Panel>()
  const [busy, lock] = useState(false)
  const button = useRef<HTMLButtonElement>(null)
  const close = () => open(undefined)
  const rows = page.images.filter(row => selection.picked.has(row.id))
  const count = rows.length
  const label = (kind: Panel['kind']) => (kind === 'move' || kind === 'delete' ? labels[kind] : text[kind])
  const items = activeFilters(props)
  const select = selection.active ? text.exit : text.select
  const sortName = text.sort + ' · ' + text[sort as (typeof sorts)[number]]
  const toggle = () => selection.reset(!selection.active)
  const disabled = count === 0 || count > 100
  const small = width < 520
  return (
    <>
      <Toolbar label={text.toolbar} className={styles.tools}>
        <ToolbarGroup className={styles.query}>
          <SearchField
            className={styles.search}
            aria-label={text.search}
            placeholder={text.search}
            clearLabel={text.clear}
            value={term}
            onValueChange={setTerm}
            loading={collection.loading && !page.images.length}
            autoComplete="off"
          />
          <FilterPanel {...props} button={button} compact={small} count={items.length} />
          <Menu
            label={text.sort}
            trigger={
              <ToolIcon aria-label={sortName}>
                <SortAscendingIcon />
              </ToolIcon>
            }
          >
            <MenuRadioGroup value={sort} onValueChange={value => setSort(value)}>
              {sorts.map(key => (
                <MenuRadioItem key={key} value={key} label={text[key]} />
              ))}
            </MenuRadioGroup>
          </Menu>
        </ToolbarGroup>
        <ToolbarGroup className={styles.commands}>
          {small ? (
            <ToolIcon aria-label={select} aria-pressed={selection.active} onClick={toggle}>
              {selection.active ? <XIcon /> : <CheckSquareIcon />}
            </ToolIcon>
          ) : (
            <Button
              variant="ghost"
              icon={selection.active ? <XIcon /> : <CheckSquareIcon />}
              aria-pressed={selection.active}
              onClick={toggle}
            >
              {select}
            </Button>
          )}
          <Menu
            label={text.more}
            align="end"
            trigger={
              <ToolIcon aria-label={text.more}>
                <DotsThreeIcon />
              </ToolIcon>
            }
          >
            <MenuItem label={text.manage} icon={<TagIcon />} onClick={() => open({ kind: 'manage' })} />
          </Menu>
        </ToolbarGroup>
      </Toolbar>
      <FilterChips {...props} items={items} button={button} limit={small ? 1 : width < 680 ? 2 : 3} />
      {selection.active && (
        <div className={styles.batch} role="group" aria-label={text.batch}>
          <strong aria-live="polite">{text.count(count)}</strong>
          {count > 100 && <span role="alert">{text.max}</span>}
          <Button size="sm" variant="ghost" onClick={selection.all}>
            {text.all}
          </Button>
          <Button size="sm" variant="ghost" onClick={() => selection.reset(true)}>
            {text.clearAll}
          </Button>
          {width < 720 ? (
            <Menu
              label={text.batch}
              align="end"
              trigger={
                <ToolIcon aria-label={text.batch}>
                  <DotsThreeIcon />
                </ToolIcon>
              }
            >
              {operations.map(kind => (
                <MenuItem
                  key={kind}
                  disabled={disabled}
                  tone={kind === 'delete' ? 'danger' : 'neutral'}
                  label={label(kind)}
                  onClick={() => open({ kind, rows })}
                />
              ))}
            </Menu>
          ) : (
            operations.map(kind => (
              <Button
                key={kind}
                size="sm"
                variant="ghost"
                disabled={disabled}
                tone={kind === 'delete' ? 'danger' : 'neutral'}
                onClick={() => open({ kind, rows })}
              >
                {label(kind)}
              </Button>
            ))
          )}
        </div>
      )}
      {panel && (
        <Dialog.Root
          open
          onOpenChange={value => {
            if (!value && !busy) close()
          }}
        >
          <Dialog.Portal>
            <Dialog.Backdrop className="backdrop" />
            <Dialog.Popup className="editor organize">
              <div className="tool-row">
                <Dialog.Title>{label(panel.kind)}</Dialog.Title>
                <Dialog.Close disabled={busy} aria-label={text.close}>
                  ×
                </Dialog.Close>
              </div>
              {panel.kind === 'manage' ? (
                <TagPicker {...props} manage create />
              ) : (
                <Batch {...props} panel={panel} close={close} busy={busy} lock={lock} />
              )}
            </Dialog.Popup>
          </Dialog.Portal>
        </Dialog.Root>
      )}
    </>
  )
}
