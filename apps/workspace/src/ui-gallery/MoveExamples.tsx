import { useLayoutEffect, useMemo, useRef, useState } from 'react'
import { CheckIcon } from '@phosphor-icons/react/dist/csr/Check'
import { FolderPlusIcon } from '@phosphor-icons/react/dist/csr/FolderPlus'
import { XIcon } from '@phosphor-icons/react/dist/csr/X'
import { Button, IconButton } from '../ui/actions/Actions'
import { FolderPicker } from '../ui/fields/FolderPicker'
import { TextField } from '../ui/fields/TextField'
import { useToast } from '../ui/feedback/Toast'
import { Dialog, DialogClose } from '../ui/floating/Dialog'
import { moveTargets, type MoveKind } from './pickerDirectories'
import type { Directory } from './treeDirectories'
import styles from './TreePickerSamples.module.scss'

function NewFolder({
  zh,
  duplicate,
  create,
  cancel,
}: {
  zh: boolean
  duplicate: (name: string) => boolean
  create: (name: string) => void
  cancel: () => void
}) {
  const input = useRef<HTMLInputElement>(null)
  const editor = useRef<HTMLDivElement>(null)
  const [name, setName] = useState('')
  const [error, setError] = useState('')
  useLayoutEffect(() => {
    input.current?.focus({ preventScroll: true })
    editor.current?.scrollIntoView({ block: 'nearest' })
  }, [error])
  function confirm() {
    const text = name.trim()
    if (!text || Array.from(text).length > 64 || /[\p{Cc}\p{Zl}\p{Zp}]/u.test(text)) {
      setError(zh ? '请输入 1–64 个有效字符' : 'Enter 1–64 valid characters')
    } else if (duplicate(text)) {
      setError(zh ? '此处有同名文件夹' : 'A folder with this name already exists')
    } else create(text)
  }
  return (
    <div
      ref={editor}
      className={styles.editor}
      onKeyDown={event => {
        if (event.key === 'Escape') {
          event.stopPropagation()
          if (event.nativeEvent.isComposing || event.nativeEvent.keyCode === 229) return
          event.preventDefault()
          cancel()
        }
      }}
    >
      <TextField
        ref={input}
        label={zh ? '文件夹名称' : 'Folder name'}
        hideLabel
        size="sm"
        variant="outline"
        placeholder={zh ? '新文件夹' : 'New folder'}
        value={name}
        error={error}
        onChange={e => {
          setName(e.currentTarget.value)
          setError('')
        }}
        onKeyDown={e => {
          if (e.key === 'Enter') {
            e.preventDefault()
            if (!e.repeat) confirm()
          }
        }}
      />
      <IconButton aria-label={zh ? '创建' : 'Create'} size="xs" onClick={confirm} disabled={!name.trim()}>
        <CheckIcon />
      </IconButton>
      <IconButton aria-label={zh ? '放弃新建' : 'Discard new folder'} size="xs" onClick={cancel}>
        <XIcon />
      </IconButton>
    </div>
  )
}

type Props = {
  zh: boolean
  rows: Directory[]
  setRows: (rows: Directory[]) => void
  labels: { searchLabel: string; clearLabel: string; placeholder: string; emptyLabel: string }
}

export function MoveExamples({ zh, rows, setRows, labels }: Props) {
  const toast = useToast()
  const [images, setImages] = useState(['inbox', 'desktop', 'inbox'])
  const [kind, setKind] = useState<MoveKind>('image')
  const [open, setOpen] = useState(false)
  const [target, select] = useState<string | null>(null)
  const [creating, setCreating] = useState(false)
  const opener = useRef<HTMLButtonElement>(null)
  const cancel = useRef<HTMLButtonElement>(null)
  const model = useMemo(() => moveTargets(rows, images, kind, zh), [rows, images, kind, zh])
  const valid = target !== null && !model.reason(target)
  const blocked = valid ? model.creationError(target) : undefined
  const summary =
    kind === 'folder'
      ? model.label('faolan')
      : kind === 'batch'
        ? zh
          ? images.length + ' 张图片'
          : images.length + ' images'
        : 'Faolan · Winter portrait.png'

  function move() {
    if (!valid || creating) return
    if (kind === 'folder') setRows(rows.map(row => (row.id === 'faolan' ? { ...row, parent: target } : row)))
    else setImages(images.map((parent, index) => (kind === 'batch' || index === 0 ? target : parent)))
    setOpen(false)
    toast.show({ tone: 'success', message: (zh ? '已移至 ' : 'Moved to ') + model.label(target) })
  }

  function create(name: string) {
    if (!valid || blocked) return
    const id = 'created-' + rows.length
    setRows([...rows, { id, name, parent: target }])
    setCreating(false)
    select(id)
  }

  const actions: [MoveKind, string][] = [
    ['image', zh ? '移动图片' : 'Move image'],
    ['batch', zh ? '批量移动' : 'Move images'],
    ['folder', zh ? '移动文件夹' : 'Move folder'],
    ['empty', zh ? '无可用目标' : 'No destinations'],
  ]
  const title = zh ? '移动到' : 'Move to'
  const newFolder = zh ? '新建文件夹' : 'New folder'
  return (
    <>
      {actions.map(([mode, label]) => (
        <Button
          key={mode}
          onClick={event => {
            opener.current = event.currentTarget
            select(null)
            setKind(mode)
            setCreating(false)
            setOpen(true)
          }}
        >
          {label}
        </Button>
      ))}
      <Dialog
        open={open}
        title={title}
        initialFocus={cancel}
        finalFocus={opener}
        description={summary}
        onOpenChange={(next, details) => {
          if (!next && creating && details.reason === 'escape-key') {
            details.cancel()
            setCreating(false)
            return
          }
          setOpen(next)
        }}
        footer={
          <>
            <Button
              className={styles.newFolder}
              icon={<FolderPlusIcon />}
              variant="ghost"
              disabled={!valid || !!blocked || creating}
              onClick={() => setCreating(true)}
            >
              {newFolder}
            </Button>
            <DialogClose
              render={
                <Button ref={cancel} variant="ghost">
                  {zh ? '取消' : 'Cancel'}
                </Button>
              }
            />
            <Button variant="primary" disabled={!valid || creating} onClick={move}>
              {zh ? '移动' : 'Move'}
            </Button>
          </>
        }
      >
        <FolderPicker
          {...labels}
          mode="embedded"
          className={styles.move}
          label={zh ? '目标文件夹' : 'Destination folders'}
          root={model.root}
          defaultExpanded={['root', 'characters']}
          value={target}
          onValueChange={id => {
            select(id)
            setCreating(false)
          }}
          pathLabel={(zh ? '目标' : 'Target') + (blocked ? ' · ' + blocked : '')}
          placeholder={kind === 'empty' ? (zh ? '无可用目标' : 'No destinations') : labels.placeholder}
          inlineChild={
            creating && target !== null
              ? {
                  parent: target,
                  content: (
                    <NewFolder
                      zh={zh}
                      create={create}
                      duplicate={name => model.sameName(target, name)}
                      cancel={() => setCreating(false)}
                    />
                  ),
                }
              : undefined
          }
        />
      </Dialog>
    </>
  )
}
