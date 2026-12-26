import { useEffect, useId, useRef, useState } from 'react'
import { DotsThreeIcon } from '@phosphor-icons/react/dist/csr/DotsThree'
import { FolderIcon } from '@phosphor-icons/react/dist/csr/Folder'
import { FolderPlusIcon } from '@phosphor-icons/react/dist/csr/FolderPlus'
import { PencilSimpleIcon } from '@phosphor-icons/react/dist/csr/PencilSimple'
import { TagIcon } from '@phosphor-icons/react/dist/csr/Tag'
import { UploadSimpleIcon } from '@phosphor-icons/react/dist/csr/UploadSimple'
import { XIcon } from '@phosphor-icons/react/dist/csr/X'
import { ActionRow } from '../ui/actions/ActionRow'
import { Button, IconButton } from '../ui/actions/Actions'
import { SegmentedControl } from '../ui/choices/SegmentedControl'
import { Switch } from '../ui/choices/Choices'
import { MultiSelect } from '../ui/fields/MultiSelect'
import { TextField } from '../ui/fields/TextField'
import { Dialog, ConfirmDialog, DialogClose } from '../ui/floating/Dialog'
import { Menu, MenuItem } from '../ui/floating/Menu'
import { tags, tagLabels, initialTags } from './MultiSelectSamples'
import { photos } from './previews/photos'
import layout from './Containers.module.scss'
import styles from './DialogSamples.module.scss'

type Sample = { zh: boolean; backdropClassName?: string; report: (message: string) => void }

function Cancel({ zh }: { zh: boolean }) {
  return <DialogClose render={<Button variant="ghost">{zh ? '取消' : 'Cancel'}</Button>} />
}

function Folders({ zh, backdropClassName, report }: Sample) {
  const [folder, rename] = useState<string>()
  const current = folder ?? (zh ? '冬季收藏' : 'Winter collection')
  const [mode, edit] = useState<'create' | 'rename'>('create')
  const [open, setOpen] = useState(false)
  const [name, change] = useState('')
  const [invalid, validate] = useState(false)
  const form = useId()
  const input = useRef<HTMLInputElement>(null)
  const add = useRef<HTMLButtonElement>(null)
  const more = useRef<HTMLButtonElement>(null)
  const creating = mode === 'create'
  const create = zh ? '新建文件夹' : 'Create folder'
  const actions = zh ? '更多操作' : 'More actions'
  function start(action: 'create' | 'rename') {
    edit(action)
    change(action === 'create' ? '' : current)
    validate(false)
    setOpen(true)
  }
  return (
    <div className={layout.inline}>
      <div className={styles.folder}>
        <FolderIcon size={18} />
        <strong>{current}</strong>
        <Menu
          label={actions}
          trigger={
            <IconButton aria-label={actions} ref={more}>
              <DotsThreeIcon />
            </IconButton>
          }
        >
          <MenuItem
            label={zh ? '重命名' : 'Rename'}
            icon={<PencilSimpleIcon />}
            onClick={() => start('rename')}
          />
        </Menu>
      </div>
      <Button
        ref={add}
        aria-haspopup="dialog"
        aria-expanded={open && creating}
        icon={<FolderPlusIcon />}
        onClick={() => start('create')}
      >
        {create}
      </Button>
      <Dialog
        open={open}
        onOpenChange={setOpen}
        backdropClassName={backdropClassName}
        initialFocus={input}
        finalFocus={creating ? add : more}
        title={creating ? create : zh ? '重命名文件夹' : 'Rename folder'}
        description={
          creating
            ? zh
              ? '在「插画收藏 / 2026」中创建文件夹。'
              : 'Create a folder in Illustrations / 2026.'
            : undefined
        }
        closeLabel={zh ? '关闭' : 'Close'}
        footer={
          <>
            <Cancel zh={zh} />
            <Button variant="primary" type="submit" form={form}>
              {creating ? (zh ? '创建' : 'Create') : zh ? '保存' : 'Save'}
            </Button>
          </>
        }
      >
        <form
          id={form}
          noValidate
          onSubmit={event => {
            event.preventDefault()
            const clean = name.trim()
            if (!clean) {
              validate(true)
              input.current?.focus()
              return
            }
            if (!creating) rename(clean)
            report((creating ? (zh ? '已创建 ' : 'Created ') : zh ? '已重命名为 ' : 'Renamed to ') + clean)
            setOpen(false)
          }}
        >
          <TextField
            ref={input}
            label={zh ? '文件夹名称' : 'Folder name'}
            required
            value={name}
            onChange={event => {
              change(event.target.value)
              validate(false)
            }}
            onFocus={event => {
              if (!creating) event.currentTarget.select()
            }}
            error={invalid ? (zh ? '请输入文件夹名称' : 'Enter a folder name') : undefined}
          />
        </form>
      </Dialog>
    </div>
  )
}

function TagEditor({ zh, backdropClassName, report }: Sample) {
  const [saved, save] = useState(() => initialTags(3))
  const [draft, change] = useState(saved)
  const [open, setOpen] = useState(false)
  const title = zh ? '编辑标签' : 'Edit tags'
  return (
    <div className={layout.inline}>
      <ActionRow>
        <span>{zh ? '已选标签' : 'Selected tags'}</span>
        <SegmentedControl
          label={zh ? '预设数量' : 'Presets'}
          size="sm"
          value={saved.every((id, i) => tags[i].value === id) ? String(saved.length) : ''}
          options={['3', '8', '20'].map(value => ({ value, label: value }))}
          onValueChange={n => {
            save(initialTags(Number(n)))
            report('')
          }}
        />
      </ActionRow>
      <Dialog
        trigger={<Button icon={<TagIcon />}>{title}</Button>}
        title={title}
        size="lg"
        backdropClassName={backdropClassName}
        open={open}
        onOpenChange={next => {
          if (next) change(saved)
          setOpen(next)
        }}
        description={
          zh
            ? '搜索已有标签，或移除不再需要的标签。'
            : 'Find existing tags or remove ones you no longer need.'
        }
        closeLabel={zh ? '关闭' : 'Close'}
        footer={
          <>
            <Cancel zh={zh} />
            <Button
              variant="primary"
              onClick={() => {
                save(draft)
                setOpen(false)
                report(zh ? '已保存 ' + draft.length + ' 个标签' : draft.length + ' tags saved')
              }}
            >
              {zh ? '保存' : 'Save'}
            </Button>
          </>
        }
      >
        <MultiSelect
          {...tagLabels(zh)}
          label={zh ? '标签' : 'Tags'}
          options={tags}
          value={draft}
          onValueChange={change}
        />
      </Dialog>
    </div>
  )
}
const files = photos.slice(0, 8).map((photo, i) => ({
  src: photo.src,
  name: photo.name + (i === 2 ? '-winter-sketchbook-northern-lights-panorama-2026' : '') + '.jpg',
  tenths: [24, 18, 47, 32, 16, 29, 23, 12][i],
}))
function UploadPreview({ zh, backdropClassName, report }: Sample) {
  const [items, update] = useState(files)
  const [open, setOpen] = useState(false)
  const title = zh ? '上传图片' : 'Upload images'
  const count = items.length
  const total = (items.reduce((sum, f) => sum + f.tenths, 0) / 10).toFixed(1) + ' MB'
  const summary = zh ? count + ' 张图片' : count + (count === 1 ? ' image' : ' images')
  return (
    <Dialog
      size="xl"
      title={title}
      trigger={<Button icon={<UploadSimpleIcon />}>{title}</Button>}
      open={open}
      onOpenChange={next => {
        if (next) update(files)
        setOpen(next)
      }}
      backdropClassName={backdropClassName}
      description={zh ? '确认要上传的图片及目标位置。' : 'Check the files and destination before uploading.'}
      closeLabel={zh ? '关闭' : 'Close'}
      footer={
        <>
          <Cancel zh={zh} />
          <Button
            variant="primary"
            disabled={!count}
            onClick={() => {
              report((zh ? '已模拟上传 ' : 'Simulated upload of ') + summary)
              setOpen(false)
            }}
          >
            {(zh ? '上传 ' : 'Upload ') + summary}
          </Button>
        </>
      }
    >
      <div className={layout.inline}>
        <div className={styles.folder}>
          <FolderIcon size={16} />
          {zh ? '插画收藏 / 2026' : 'Illustrations / 2026'}
        </div>
        <span className={styles.meta}>
          {summary} · {total}
        </span>
      </div>
      <ul className={styles.files}>
        {items.map(file => (
          <li key={file.name}>
            <img src={file.src} alt="" />
            <span>{file.name}</span>
            <span className={styles.meta}>{(file.tenths / 10).toFixed(1)} MB</span>
            <IconButton
              size="sm"
              aria-label={(zh ? '移除 ' : 'Remove ') + file.name}
              onClick={() => update(items.filter(f => f !== file))}
            >
              <XIcon />
            </IconButton>
          </li>
        ))}
      </ul>
    </Dialog>
  )
}

export function DialogSamples({ zh }: { zh: boolean }) {
  const [backdrop, choose] = useState<'dim' | 'soft'>('dim')
  const [preview, show] = useState(false)
  const [message, report] = useState('')
  const props = { zh, report, backdropClassName: backdrop === 'soft' ? styles.soft : undefined }
  return (
    <article className={layout.page}>
      <div className={layout.inline}>
        <h1>Dialog</h1>
        <SegmentedControl
          label={zh ? '遮罩' : 'Backdrop'}
          value={backdrop}
          onValueChange={choose}
          options={[
            { value: 'dim', label: 'A · Dim' },
            { value: 'soft', label: 'B · Soft Blur' },
          ]}
        />
      </div>
      <h2>{zh ? '文件夹' : 'Folders'}</h2>
      <Folders {...props} />
      <h2>{zh ? '图片操作' : 'Image actions'}</h2>
      <div className={layout.stack}>
        <TagEditor {...props} />
        <div className={layout.inline}>
          <Switch
            size="sm"
            label={zh ? '显示缩略图' : 'Show thumbnails'}
            checked={preview}
            onCheckedChange={show}
          />
          <UploadPreview {...props} />
        </div>
        {preview && (
          <div className={styles.preview}>
            {files.map(f => (
              <img key={f.name} alt="" src={f.src} />
            ))}
          </div>
        )}
        <output>
          {message ||
            (zh ? '仅演示本地操作，不会更改图库。' : 'Local examples only. Your gallery stays unchanged.')}
        </output>
      </div>
    </article>
  )
}

function AsyncConfirmation({ zh, report }: Sample) {
  const [open, setOpen] = useState(false)
  const [name, change] = useState('')
  const [pending, setPending] = useState(false)
  const [failed, fail] = useState(false)
  const timer = useRef<number>(undefined)
  useEffect(() => () => window.clearTimeout(timer.current), [])
  const title = zh ? '保存显示方案' : 'Save preset'
  return (
    <ConfirmDialog
      title={title}
      trigger={<Button>{title}</Button>}
      open={open}
      onOpenChange={next => {
        if (next) {
          change(zh ? '插画浏览' : 'Illustrations')
          fail(false)
        }
        setOpen(next)
      }}
      pending={pending}
      error={
        failed && !pending ? (zh ? '保存失败，请重试。' : 'Could not save. Please try again.') : undefined
      }
      cancelLabel={zh ? '取消' : 'Cancel'}
      confirmLabel={failed ? (zh ? '重试' : 'Retry') : zh ? '保存' : 'Save'}
      onConfirm={() => {
        if (timer.current !== undefined) return
        setPending(true)
        timer.current = window.setTimeout(() => {
          timer.current = undefined
          setPending(false)
          if (!failed) fail(true)
          else {
            report((zh ? '已保存 ' : 'Saved ') + name)
            setOpen(false)
          }
        }, 1500)
      }}
    >
      <TextField
        label={zh ? '方案名称' : 'Preset name'}
        value={name}
        readOnly={pending}
        onChange={e => change(e.target.value)}
      />
    </ConfirmDialog>
  )
}

export function ConfirmDialogSamples({ zh }: { zh: boolean }) {
  const [reset, showReset] = useState(false)
  const [remove, showRemove] = useState(false)
  const [message, report] = useState('')
  const cancelLabel = zh ? '取消' : 'Cancel'
  return (
    <article className={layout.page}>
      <h1>ConfirmDialog</h1>
      <h2>{zh ? '普通与危险操作' : 'Standard and destructive actions'}</h2>
      <ActionRow>
        <ConfirmDialog
          title={zh ? '重置显示设置？' : 'Reset display settings?'}
          trigger={<Button>{zh ? '重置显示设置' : 'Reset display settings'}</Button>}
          description={
            zh ? '将恢复默认的图片显示设置。' : 'This restores the default image display settings.'
          }
          cancelLabel={cancelLabel}
          confirmLabel={zh ? '重置' : 'Reset'}
          open={reset}
          onOpenChange={showReset}
          onConfirm={() => {
            report(zh ? '已模拟重置显示设置' : 'Simulated reset')
            showReset(false)
          }}
        />
        <ConfirmDialog
          danger
          title={zh ? '删除这 3 张图片？' : 'Delete these 3 images?'}
          trigger={<Button tone="danger">{zh ? '删除图片' : 'Delete images'}</Button>}
          description={zh ? '删除后将无法恢复。' : 'This cannot be undone.'}
          cancelLabel={cancelLabel}
          confirmLabel={zh ? '删除' : 'Delete'}
          open={remove}
          onOpenChange={showRemove}
          onConfirm={() => {
            report(zh ? '已模拟删除 3 张图片' : 'Simulated deletion of 3 images')
            showRemove(false)
          }}
        />
      </ActionRow>
      <h2>{zh ? '异步确认' : 'Async confirmation'}</h2>
      <div className={layout.stack}>
        <ActionRow>
          <AsyncConfirmation zh={zh} report={report} />
          <span className={styles.meta}>
            {zh ? '首次保存失败，重试后成功。' : 'The first save fails. Retry to finish.'}
          </span>
        </ActionRow>
        <output>
          {message ||
            (zh ? '仅演示本地操作，不会更改图库。' : 'Local examples only. Your gallery stays unchanged.')}
        </output>
      </div>
    </article>
  )
}
