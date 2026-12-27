import { useId, useMemo, useRef, useState } from 'react'
import { ArrowCounterClockwiseIcon } from '@phosphor-icons/react/dist/csr/ArrowCounterClockwise'
import { ArrowBendUpRightIcon } from '@phosphor-icons/react/dist/csr/ArrowBendUpRight'
import { FolderPlusIcon } from '@phosphor-icons/react/dist/csr/FolderPlus'
import { PencilSimpleIcon } from '@phosphor-icons/react/dist/csr/PencilSimple'
import { TrashIcon } from '@phosphor-icons/react/dist/csr/Trash'
import { Tree, type TreeProps } from '../ui/navigation/Tree'
import { Button } from '../ui/actions/Actions'
import { Kbd } from '../ui/components/Kbd'
import { TextField } from '../ui/fields/TextField'
import { Dialog, DialogClose, ConfirmDialog } from '../ui/floating/Dialog'
import { MenuItem, MenuSeparator, Submenu } from '../ui/floating/Menu'
import { directories, initialBranches, directoryModel } from './treeDirectories'
import layout from './Containers.module.scss'
import styles from './TreeSamples.module.scss'

type Edit = { id: string; kind: 'create' | 'rename' | 'delete' }

// Build the destination list only when a submenu is opened.
function Destinations({
  source,
  model,
  move,
  rows,
}: {
  source: string
  model: ReturnType<typeof directoryModel>
  move: (source: string, target: string) => void
  rows: typeof directories
}) {
  return rows
    .filter(row => model.canDrop(source, row.id))
    .map(row => <MenuItem key={row.id} label={model.label(row.id)} onClick={() => move(source, row.id)} />)
}

function DirectoryExample({ zh }: { zh: boolean }) {
  const [rows, setRows] = useState(directories)
  const [current, activate] = useState('ref')
  const [expanded, expand] = useState(new Set(initialBranches))
  const [message, report] = useState('')
  const [edit, setEdit] = useState<Edit>()
  const [name, setName] = useState('')
  const counter = useRef(0)
  const opener = useRef<HTMLElement>(null)
  const input = useRef<HTMLInputElement>(null)
  const form = useId()
  const model = useMemo(() => directoryModel(rows, zh), [rows, zh])
  const create = zh ? '新建子文件夹' : 'New subfolder'
  const rename = zh ? '重命名' : 'Rename'
  const remove = zh ? '删除' : 'Delete'
  const cancel = zh ? '取消' : 'Cancel'
  const creating = edit?.kind === 'create'
  function begin(id: string, kind: Edit['kind']) {
    if (!model.writable(id) || (kind !== 'create' && id === 'root')) return
    setEdit({ id, kind })
    setName(kind === 'create' ? '' : model.label(id))
  }
  function move(source: string, target: string) {
    if (!model.canDrop(source, target)) return
    setRows(rows.map(row => (row.id === source ? { ...row, parent: target } : row)))
    expand(new Set([...expanded, ...model.path(target)]))
    report(model.label(source) + (zh ? ' 已移至 ' : ' moved to ') + model.label(target))
  }
  function save() {
    if (!edit || !name.trim()) return
    const label = name.trim()
    if (creating) {
      setRows([...rows, { id: 'custom-' + counter.current++, parent: edit.id, name: label }])
      expand(new Set([...expanded, edit.id]))
    } else {
      setRows(rows.map(row => (row.id === edit.id ? { ...row, name: label, zh: undefined } : row)))
    }
    report((creating ? create : rename) + ' · ' + label)
    setEdit(undefined)
  }
  function discard() {
    if (!edit) return
    const kept = rows.filter(row => !model.path(row.id).includes(edit.id))
    setRows(kept)
    if (model.path(current).includes(edit.id)) activate(model.path(edit.id).at(-2) ?? 'root')
    report((zh ? '已删除 ' : 'Deleted ') + model.label(edit.id))
    setEdit(undefined)
  }
  const props: Omit<TreeProps, 'label'> = {
    items: model.items,
    expanded,
    onExpandedChange: expand,
    current,
    onActivate: id => {
      activate(id)
      report('')
    },
    onRename: id => begin(id, 'rename'),
    drag: { canDrag: model.canDrag, canDrop: model.canDrop, onDrop: move },
    actions: ({ id, label }) =>
      model.writable(id)
        ? {
            label: (zh ? '更多操作 · ' : 'More actions · ') + label,
            children: (
              <>
                <MenuItem icon={<FolderPlusIcon />} label={create} onClick={() => begin(id, 'create')} />
                {id !== 'root' && (
                  <>
                    <MenuItem
                      icon={<PencilSimpleIcon />}
                      label={rename}
                      shortcut="F2"
                      onClick={() => begin(id, 'rename')}
                    />
                    <Submenu icon={<ArrowBendUpRightIcon />} label={zh ? '移动到' : 'Move to'}>
                      <Destinations source={id} model={model} move={move} rows={rows} />
                    </Submenu>
                    <MenuSeparator />
                    <MenuItem
                      icon={<TrashIcon />}
                      tone="danger"
                      label={remove}
                      onClick={() => begin(id, 'delete')}
                    />
                  </>
                )}
              </>
            ),
          }
        : undefined,
  }

  function close(open: boolean) {
    if (!open) setEdit(undefined)
  }
  return (
    <>
      <div
        className={styles.pair}
        onFocusCapture={event => {
          const target = event.target
          const view = target.closest('[role=tree]')
          if (view) opener.current = target
        }}
      >
        {['A · Clean', 'B · Subtle Guides'].map((label, i) => (
          <section key={label}>
            <h2>{label}</h2>
            <div className={styles.frame} data-surface="shell">
              <Tree {...props} label={label} className={i === 1 ? styles.guides : undefined} />
            </div>
          </section>
        ))}
      </div>
      <section className={styles.activity}>
        <h2>{zh ? '目录操作' : 'Directory actions'}</h2>
        <div className={styles.detail}>
          <strong>{zh ? '当前位置' : 'Current location'}</strong>
          <div>{model.path(current).map(model.label).join(' / ')}</div>
          {message && <output>{message}</output>}
        </div>
        <p>
          {zh
            ? '拖动目录，或从更多操作中选择「移动到」。'
            : 'Drag a folder or choose Move to from its actions.'}
        </p>
        <div className={styles.key}>
          <Kbd>F2</Kbd>
          {rename}
        </div>
        <div className={styles.key}>
          <Kbd>Shift + F10</Kbd>
          {zh ? '打开右键菜单' : 'Context menu'}
        </div>
      </section>
      <Dialog
        open={!!edit && edit.kind !== 'delete'}
        onOpenChange={close}
        initialFocus={input}
        finalFocus={opener}
        title={creating ? create : rename}
        description={edit && creating ? model.path(edit.id).map(model.label).join(' / ') : undefined}
        footer={
          <>
            <DialogClose render={<Button variant="ghost">{cancel}</Button>} />
            <Button variant="primary" type="submit" form={form} disabled={!name.trim()}>
              {zh ? '确定' : 'Confirm'}
            </Button>
          </>
        }
      >
        <form
          id={form}
          onSubmit={e => {
            e.preventDefault()
            save()
          }}
        >
          <TextField
            ref={input}
            label={zh ? '文件夹名称' : 'Folder name'}
            value={name}
            onChange={e => setName(e.target.value)}
            onFocus={e => e.target.select()}
          />
        </form>
      </Dialog>
      <ConfirmDialog
        open={edit?.kind === 'delete'}
        onOpenChange={close}
        danger
        title={zh ? '删除示例目录？' : 'Delete sample folder?'}
        description={edit ? model.label(edit.id) : undefined}
        cancelLabel={cancel}
        confirmLabel={remove}
        onConfirm={discard}
      />
    </>
  )
}

export function TreeSamples({ zh }: { zh: boolean }) {
  const [version, reset] = useState(0)
  return (
    <article className={layout.page}>
      <div className={layout.inline}>
        <h1>Tree</h1>
        <Button size="sm" icon={<ArrowCounterClockwiseIcon />} onClick={() => reset(value => value + 1)}>
          {zh ? '重置示例' : 'Reset example'}
        </Button>
      </div>
      <div className={styles.examples}>
        <DirectoryExample key={version} zh={zh} />
      </div>
    </article>
  )
}
