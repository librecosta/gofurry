import { useRef, useState, type HTMLAttributes, type ReactNode, type Ref, type RefObject } from 'react'
import { CopyIcon } from '@phosphor-icons/react/dist/csr/Copy'
import { FolderOpenIcon } from '@phosphor-icons/react/dist/csr/FolderOpen'
import { ImageIcon } from '@phosphor-icons/react/dist/csr/Image'
import { InfoIcon } from '@phosphor-icons/react/dist/csr/Info'
import { PencilSimpleIcon } from '@phosphor-icons/react/dist/csr/PencilSimple'
import { TagIcon } from '@phosphor-icons/react/dist/csr/Tag'
import { TrashIcon } from '@phosphor-icons/react/dist/csr/Trash'
import { ConfirmDialog } from '../ui/floating/Dialog'
import { ContextMenu, MenuItem, MenuSeparator } from '../ui/floating/Menu'
import { useToast } from '../ui/feedback/Toast'
import { copyValue } from './CopyValue'
import type { Preview } from './InspectorDetails'
import type { Resource } from './previews/inspectorResources'
import styles from './InspectorSample.module.scss'

export type ResourceTarget = { item: Resource; button: HTMLButtonElement }
type MenuProps = {
  zh: boolean
  selecting: boolean
  show: Preview
  onDetails: (target: ResourceTarget) => void
  onDelete: (target: ResourceTarget) => void
}

export function ResourceCommands({
  zh,
  selecting,
  show,
  onDetails,
  onDelete,
  target,
}: MenuProps & { target: ResourceTarget }) {
  const { item, button } = target
  const toast = useToast()
  const notify = (message: string) => toast.show({ message })
  const simulate = (label: string) => notify((zh ? '演示 · ' : 'Demo · ') + label + ' · ' + item.name)
  const move = zh ? '移动到' : 'Move to'
  const edit = item.kind === 'image' ? (zh ? '编辑标签' : 'Edit tags') : zh ? '重命名' : 'Rename'
  const details = zh ? '查看详细信息' : 'View details'
  return (
    <>
      {item.kind === 'image' && (
        <MenuItem label={zh ? '预览' : 'Preview'} icon={<ImageIcon />} onClick={() => show(item, button)} />
      )}
      <MenuItem
        label={selecting ? details + (zh ? '（请先退出选择）' : ' (exit selection first)') : details}
        disabled={selecting}
        icon={<InfoIcon />}
        onClick={() => onDetails(target)}
      />
      {item.kind === 'image' && (
        <MenuItem
          label={zh ? '复制文件名' : 'Copy filename'}
          icon={<CopyIcon />}
          onClick={() => copyValue(item.name, zh, notify)}
        />
      )}
      <MenuSeparator />
      <MenuItem label={move} icon={<FolderOpenIcon />} onClick={() => simulate(move)} />
      <MenuItem
        label={edit}
        icon={item.kind === 'image' ? <TagIcon /> : <PencilSimpleIcon />}
        onClick={() => simulate(edit)}
      />
      <MenuSeparator />
      <MenuItem
        label={zh ? '删除' : 'Delete'}
        tone="danger"
        icon={<TrashIcon />}
        onClick={() => onDelete(target)}
      />
    </>
  )
}

// One Base UI context trigger for the grid. Bind its input handlers to the actual
// buttons so keyboard anchoring, focus and touch all use the individual resource.
export type ResourceEvents = HTMLAttributes<HTMLElement>
type GridProps = {
  ref?: Ref<HTMLDivElement>
  renderRows: (events: ResourceEvents) => ReactNode
  clear: () => void
}
function Area({
  ref,
  renderRows,
  clear,
  onContextMenu,
  onKeyDown,
  onTouchStart,
  onTouchMove,
  onTouchEnd,
  onTouchCancel,
  style,
  'data-popup-open': popupOpen,
}: GridProps & ResourceEvents & { 'data-popup-open'?: string }) {
  return (
    <div
      ref={ref}
      data-resources=""
      className={styles.resources}
      onClick={event => {
        if (event.target === event.currentTarget) clear()
      }}
      // Let the browser handle gaps without forwarding them to the document trigger.
      onContextMenu={event => event.stopPropagation()}
    >
      {renderRows({
        onContextMenu,
        onKeyDown,
        onTouchStart,
        onTouchMove,
        onTouchEnd(event) {
          // Consuming a long press must also suppress the browser's release click.
          if (popupOpen !== undefined && event.cancelable) event.preventDefault()
          onTouchEnd?.(event)
        },
        onTouchCancel,
        style,
        'aria-haspopup': 'menu',
      })}
    </div>
  )
}

export function ResourceMenu({
  renderRows,
  clear,
  commands,
  items,
}: GridProps & {
  commands: MenuProps
  items: Resource[]
}) {
  const [target, setTarget] = useState<ResourceTarget>()
  return (
    <ContextMenu
      finalFocus={() => {
        // Re-anchoring a still open menu changes the resource that should regain focus.
        const active = document.activeElement
        if (active && active !== document.body && !active.closest('[role="menu"]')) return false
        return target?.button
      }}
      label={target?.item.name ?? (commands.zh ? '项目操作' : 'Item actions')}
      trigger={<Area renderRows={renderRows} clear={clear} />}
      onOpenChange={(open, details) => {
        if (!open) return
        const node = details.event.target
        const button =
          node instanceof Element ? node.closest<HTMLButtonElement>('button[data-resource]') : null
        const item = items.find(row => row.id === button?.dataset.resource)
        if (!item || !button) return details.cancel()
        setTarget({ item, button })
      }}
    >
      {target && <ResourceCommands {...commands} target={target} />}
    </ContextMenu>
  )
}

export function useResourceRemoval(
  zh: boolean,
  onRemove: (id: string) => void,
  viewport: RefObject<HTMLDivElement | null>,
) {
  const [target, setTarget] = useState<ResourceTarget>()
  const [open, setOpen] = useState(false)
  const next = useRef<HTMLElement | null>(null)
  return {
    onDelete: (target: ResourceTarget) => {
      next.current = target.button
      setTarget(target)
      setOpen(true)
    },
    confirmation: target && (
      <ConfirmDialog
        danger
        open={open}
        onOpenChange={setOpen}
        title={
          target.item.kind === 'image'
            ? zh
              ? '删除图片？'
              : 'Delete image?'
            : zh
              ? '删除文件夹？'
              : 'Delete folder?'
        }
        description={
          zh
            ? '只从当前预览中移除此项目，重置预览即可恢复。'
            : 'Only this item will be removed from the preview. Reset the preview to restore it.'
        }
        cancelLabel={zh ? '取消' : 'Cancel'}
        confirmLabel={zh ? '删除' : 'Delete'}
        finalFocus={() => next.current}
        onConfirm={() => {
          const region = viewport.current
          if (region) {
            const buttons = Array.from(
              region.querySelectorAll<HTMLButtonElement>('button[data-resource]:not([hidden] *)'),
            )
            const index = buttons.findIndex(button => button.dataset.resource === target.item.id)
            next.current = buttons[index + 1] ?? buttons[index - 1] ?? region
          }
          setOpen(false)
          onRemove(target.item.id)
        }}
      >
        {target.item.name}
      </ConfirmDialog>
    ),
  }
}
