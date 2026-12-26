import { useEffect, useRef, useState, type ReactNode } from 'react'
import { CopyIcon } from '@phosphor-icons/react/dist/csr/Copy'
import { FolderPlusIcon } from '@phosphor-icons/react/dist/csr/FolderPlus'
import { FolderSimpleIcon } from '@phosphor-icons/react/dist/csr/FolderSimple'
import { ArrowRightIcon } from '@phosphor-icons/react/dist/csr/ArrowRight'
import { Button } from '../ui/actions/Actions'
import { ActionRow } from '../ui/actions/ActionRow'
import { Switch } from '../ui/choices/Choices'
import { SegmentedControl } from '../ui/choices/SegmentedControl'
import { TextField } from '../ui/fields/TextField'
import { Dialog, DialogClose } from '../ui/floating/Dialog'
import { Drawer } from '../ui/floating/Drawer'
import { InlineNotice } from '../ui/feedback/InlineNotice'
import { ToastProvider, useToast, type ToastMessage } from '../ui/feedback/Toast'
import { photos } from './previews/photos'
import layout from './Containers.module.scss'
import styles from './FeedbackSamples.module.scss'

type Sample = { zh: boolean }
type Position = 'center' | 'right'

function Notifications({ zh, position, children }: Sample & { position: Position; children: ReactNode }) {
  return (
    <ToastProvider
      label={zh ? '操作通知' : 'Notifications'}
      closeLabel={zh ? '关闭通知' : 'Dismiss notification'}
      className={position === 'right' ? styles.right : undefined}
    >
      {children}
    </ToastProvider>
  )
}

// A newer simulation supersedes the previous response for this operation.
// update() only affects a still-open notification.
function useSimulatedSave(zh: boolean) {
  const toast = useToast()
  const pending = useRef<number>(undefined)
  useEffect(() => () => window.clearTimeout(pending.current), [])
  function save(fail: boolean) {
    window.clearTimeout(pending.current)
    const id = toast.show({ id: 'save', tone: 'loading', message: zh ? '正在保存更改…' : 'Saving changes…' })
    if (!id) return
    pending.current = window.setTimeout(() => {
      toast.update(
        id,
        fail
          ? {
              tone: 'error',
              message: zh ? '保存失败，请重试。' : 'Could not save changes.',
              action: { label: zh ? '重试' : 'Retry', onClick: () => save(false) },
            }
          : { tone: 'success', message: zh ? '已保存更改' : 'Changes saved' },
      )
    }, 1450)
  }
  return save
}

function Examples({ zh }: Sample) {
  const toast = useToast()
  const save = useSimulatedSave(zh)
  const [moved, setMoved] = useState(false)
  const folder: ToastMessage = { tone: 'success', message: zh ? '已创建文件夹' : 'Folder created' }
  const copied: ToastMessage = { tone: 'info', message: zh ? '已复制图片链接' : 'Image link copied' }
  const warning: ToastMessage = {
    tone: 'warning',
    message: zh ? '存储空间即将用完' : 'Storage is almost full',
    dismissible: true,
  }
  const failure: ToastMessage = {
    tone: 'error',
    message: zh ? '无法移动图片，请检查目标文件夹。' : 'Could not move images. Check the destination folder.',
  }
  const summary: ToastMessage = {
    tone: 'warning',
    title: zh ? '上传完成' : 'Upload complete',
    message: zh ? '18 张图片上传成功，2 张失败。' : '18 uploaded, 2 failed.',
    description: zh ? '可在上传列表中查看失败原因。' : 'Review failed files in the upload list.',
    dismissible: true,
  }
  const loading = {
    id: 'batch',
    tone: 'loading',
    message: zh ? '正在移动 8 张图片…' : 'Moving 8 images…',
  } as const
  function move() {
    const id = toast.show({
      id: 'move',
      tone: 'success',
      message: zh ? '已将 8 张图片移至「冬季收藏」' : 'Moved 8 images to Winter collection',
      action: {
        label: zh ? '撤销' : 'Undo',
        onClick: id => {
          setMoved(false)
          toast.update(id, { tone: 'success', message: zh ? '已撤销移动' : 'Move undone' })
        },
      },
    })
    if (id) setMoved(true)
  }
  function burst(count: number) {
    for (const item of [folder, copied, warning, failure, summary].slice(0, count))
      toast.show({ ...item, dismissible: true })
  }
  return (
    <>
      <h2>{zh ? '基础反馈' : 'Feedback'}</h2>
      <ActionRow>
        <Button onClick={() => toast.show(folder)}>{zh ? '成功' : 'Success'}</Button>
        <Button onClick={() => toast.show(copied)}>{zh ? '信息' : 'Info'}</Button>
        <Button onClick={() => toast.show(warning)}>{zh ? '警告' : 'Warning'}</Button>
        <Button onClick={() => toast.show(failure)}>{zh ? '错误' : 'Error'}</Button>
        <Button onClick={() => toast.show(loading)}>{zh ? '加载中' : 'Loading'}</Button>
        <Button
          variant="ghost"
          onClick={() =>
            toast.show({ id: 'batch', tone: 'success', message: zh ? '已移动 8 张图片' : 'Moved 8 images' })
          }
        >
          {zh ? '完成移动' : 'Finish move'}
        </Button>
      </ActionRow>
      <h2>{zh ? '图片操作' : 'Image actions'}</h2>
      <div className={layout.stack}>
        <div className={styles.photos}>
          {photos.slice(0, 8).map(photo => (
            <img key={photo.name} src={photo.src} alt="" />
          ))}
        </div>
        <div className={styles.caption}>
          <FolderSimpleIcon aria-hidden />
          {moved ? (zh ? '冬季收藏' : 'Winter collection') : zh ? '最近添加' : 'Recently added'} ·{' '}
          {zh ? '8 张图片' : '8 images'}
        </div>
        <ActionRow>
          <Button icon={<FolderPlusIcon />} onClick={() => toast.show(folder)}>
            {zh ? '新建文件夹' : 'New folder'}
          </Button>
          <Button icon={<CopyIcon />} onClick={() => toast.show(copied)}>
            {zh ? '复制链接' : 'Copy link'}
          </Button>
          <Button icon={<ArrowRightIcon />} onClick={move}>
            {zh ? '移动到冬季收藏' : 'Move to Winter'}
          </Button>
          <Button onClick={() => save(false)}>{zh ? '保存更改' : 'Save changes'}</Button>
          <Button onClick={() => save(true)}>{zh ? '模拟保存失败' : 'Simulate failure'}</Button>
          <Button onClick={() => toast.show(summary)}>{zh ? '上传汇总' : 'Upload summary'}</Button>
        </ActionRow>
      </div>
      <h2>{zh ? '连续通知' : 'Multiple notifications'}</h2>
      <ActionRow>
        <Button onClick={() => burst(3)}>{zh ? '连续 3 条' : 'Show 3'}</Button>
        <Button onClick={() => burst(5)}>{zh ? '连续 5 条' : 'Show 5'}</Button>
        <Button variant="ghost" onClick={() => toast.dismiss()}>
          {zh ? '全部关闭' : 'Dismiss all'}
        </Button>
      </ActionRow>
    </>
  )
}

function EditImage({ zh, name, change }: Sample & { name: string; change: (value: string) => void }) {
  const toast = useToast()
  const [error, report] = useState(false)
  return (
    <div className={layout.stack}>
      <TextField
        label={zh ? '图片名称' : 'Image name'}
        value={name}
        onChange={e => {
          change(e.target.value)
          report(false)
        }}
      />
      <ActionRow>
        <Button
          size="sm"
          variant="ghost"
          onClick={() => toast.show({ message: zh ? '已复制图片链接' : 'Image link copied' })}
        >
          {zh ? '复制链接' : 'Copy link'}
        </Button>
        <Button size="sm" variant="ghost" onClick={() => report(true)}>
          {zh ? '模拟保存失败' : 'Simulate failure'}
        </Button>
      </ActionRow>
      {error && (
        <InlineNotice live="assertive" tone="error">
          {zh ? '保存失败，请检查网络连接后重试。' : 'Could not save. Check your connection and try again.'}
        </InlineNotice>
      )}
    </div>
  )
}

function Settings({ zh }: Sample) {
  const toast = useToast()
  const save = useSimulatedSave(zh)
  const [names, setNames] = useState(true)
  const [dimensions, setDimensions] = useState(false)
  return (
    <div className={layout.stack}>
      <Switch label={zh ? '显示文件名' : 'Show file names'} checked={names} onCheckedChange={setNames} />
      <Switch
        label={zh ? '显示图片尺寸' : 'Show dimensions'}
        checked={dimensions}
        onCheckedChange={setDimensions}
      />
      <ActionRow>
        <Button variant="primary" onClick={() => save(false)}>
          {zh ? '保存设置' : 'Save settings'}
        </Button>
        <Button onClick={() => save(true)}>{zh ? '模拟保存失败' : 'Simulate failure'}</Button>
      </ActionRow>
      <Button
        variant="ghost"
        onClick={() => {
          setNames(true)
          setDimensions(false)
          toast.show({ tone: 'success', message: zh ? '已恢复默认设置' : 'Defaults restored' })
        }}
      >
        {zh ? '恢复默认设置' : 'Restore defaults'}
      </Button>
    </div>
  )
}

function Modals({ zh, position }: Sample & { position: Position }) {
  const toast = useToast()
  const [open, show] = useState(false)
  const committed = useRef(false)
  const [saved, save] = useState('summit.jpg')
  const [draft, change] = useState(saved)
  const close = zh ? '关闭' : 'Close'
  const title = zh ? '编辑图片' : 'Edit image'
  const settings = zh ? '显示设置' : 'Display settings'
  return (
    <>
      <h2>{zh ? '模态内反馈' : 'Modal feedback'}</h2>
      <ActionRow>
        <Dialog
          title={title}
          trigger={<Button>{title}</Button>}
          closeLabel={close}
          open={open}
          onOpenChange={next => {
            if (next) change(saved)
            show(next)
          }}
          onOpenChangeComplete={next => {
            if (!next && committed.current) {
              committed.current = false
              toast.show({ tone: 'success', message: zh ? '已保存图片信息' : 'Image details saved' })
            }
          }}
          footer={
            <>
              <DialogClose render={<Button variant="ghost">{zh ? '取消' : 'Cancel'}</Button>} />
              <Button
                variant="primary"
                onClick={() => {
                  save(draft)
                  committed.current = true
                  show(false)
                }}
              >
                {zh ? '保存' : 'Save'}
              </Button>
            </>
          }
        >
          <Notifications zh={zh} position={position}>
            <EditImage zh={zh} name={draft} change={change} />
          </Notifications>
        </Dialog>
        <Drawer title={settings} trigger={<Button>{settings}</Button>} closeLabel={close}>
          <Notifications zh={zh} position={position}>
            <Settings zh={zh} />
          </Notifications>
        </Drawer>
      </ActionRow>
    </>
  )
}

export function ToastSamples({ zh }: Sample) {
  const [position, setPosition] = useState<Position>('center')
  return (
    <article className={layout.page}>
      <div className={layout.inline}>
        <h1>Toast</h1>
        <SegmentedControl
          label={zh ? '通知位置' : 'Toast position'}
          size="sm"
          value={position}
          onValueChange={setPosition}
          options={[
            { value: 'center', label: 'A · Bottom Center' },
            { value: 'right', label: 'B · Bottom Right' },
          ]}
        />
      </div>
      <p className={styles.hint}>
        {zh
          ? '本地模拟操作。按 F6 进入通知区域，使用 Tab 选择操作。'
          : 'Local examples. Press F6 to reach notifications, then Tab to an action.'}
      </p>
      <Notifications zh={zh} position={position}>
        <Examples zh={zh} />
        <Modals zh={zh} position={position} />
      </Notifications>
    </article>
  )
}
