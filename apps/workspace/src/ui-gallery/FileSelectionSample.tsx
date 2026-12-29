import { useLayoutEffect, useRef, useState, type KeyboardEvent } from 'react'
import { ArrowClockwiseIcon } from '@phosphor-icons/react/dist/csr/ArrowClockwise'
import { ArrowDownIcon } from '@phosphor-icons/react/dist/csr/ArrowDown'
import { DotsThreeIcon } from '@phosphor-icons/react/dist/csr/DotsThree'
import { FolderOpenIcon } from '@phosphor-icons/react/dist/csr/FolderOpen'
import { InfoIcon } from '@phosphor-icons/react/dist/csr/Info'
import { PencilSimpleIcon } from '@phosphor-icons/react/dist/csr/PencilSimple'
import { TagIcon } from '@phosphor-icons/react/dist/csr/Tag'
import { TrashIcon } from '@phosphor-icons/react/dist/csr/Trash'
import { Button, IconButton } from '../ui/actions/Actions'
import { Checkbox } from '../ui/choices/Choices'
import { List, ListItem } from '../ui/display/List'
import { SelectionBar } from '../ui/display/SelectionBar'
import { LoadMore } from '../ui/feedback/LoadMore'
import { TextField } from '../ui/fields/TextField'
import { ConfirmDialog } from '../ui/floating/Dialog'
import { Menu, MenuItem, MenuSeparator } from '../ui/floating/Menu'
import { Popover, PopoverClose } from '../ui/floating/Popover'
import { Tooltip } from '../ui/floating/Tooltip'
import type { Example } from './ListSamples'
import { files } from './previews/files'
import styles from './ListSamples.module.scss'

const initial = files.slice(0, 10)
type FileRow = { id: string; disabled?: boolean }

export function BatchActions({
  zh,
  onAction,
  count,
  onClear,
  onDelete,
  fallbackRef,
  disabled,
}: Example & {
  disabled?: boolean
  count: number
  onClear: () => void
  onDelete: () => void
  fallbackRef: React.RefObject<HTMLElement | null>
}) {
  const [confirm, setConfirm] = useState(false)
  const [tag, setTag] = useState('')
  const trigger = useRef<HTMLButtonElement>(null)
  const move = zh ? '移动' : 'Move'
  const tags = zh ? '标签' : 'Tags'
  const more = zh ? '更多批量操作' : 'More batch actions'
  const remove = zh ? '删除' : 'Delete'
  const summary = zh ? count + ' 个项目' : count + (count === 1 ? ' item' : ' items')
  return (
    <>
      <Menu
        label={move}
        align="end"
        trigger={
          <Button
            size="sm"
            variant="ghost"
            disabled={!count || disabled}
            className={styles.batch}
            icon={<FolderOpenIcon />}
          >
            {move}
          </Button>
        }
      >
        {[zh ? '壁纸' : 'Wallpapers', 'Desktop', zh ? '参考资料' : 'References'].map(folder => (
          <MenuItem
            key={folder}
            label={folder}
            icon={<FolderOpenIcon />}
            onClick={() => onAction(move + ' · ' + summary + ' → ' + folder)}
          />
        ))}
      </Menu>
      <Popover
        size="sm"
        align="end"
        title={tags + ' · ' + summary}
        onOpenChange={open => {
          if (open) setTag('')
        }}
        trigger={
          <Button
            size="sm"
            variant="ghost"
            disabled={!count || disabled}
            className={styles.batch}
            icon={<TagIcon />}
          >
            {tags}
          </Button>
        }
        footer={
          <PopoverClose
            render={
              <Button
                size="sm"
                variant="primary"
                disabled={!tag.trim()}
                onClick={() => onAction(summary + ' · ' + tag.trim())}
              >
                {zh ? '应用' : 'Apply'}
              </Button>
            }
          />
        }
      >
        <TextField
          size="sm"
          label={zh ? '标签名称' : 'Tag name'}
          value={tag}
          onChange={e => setTag(e.target.value)}
        />
      </Popover>
      <Menu
        label={more}
        align="end"
        trigger={
          <IconButton ref={trigger} size="sm" disabled={!count || disabled} aria-label={more}>
            <DotsThreeIcon weight="bold" />
          </IconButton>
        }
      >
        <MenuItem label={zh ? '清空选择' : 'Clear selection'} onClick={onClear} />
        <MenuSeparator />
        <MenuItem label={remove} tone="danger" icon={<TrashIcon />} onClick={() => setConfirm(true)} />
      </Menu>
      <ConfirmDialog
        danger
        open={confirm}
        onOpenChange={setConfirm}
        title={zh ? '删除这 ' + count + ' 个项目？' : 'Delete ' + summary + '?'}
        description={zh ? '仅用于本地演示。' : 'This action is simulated locally.'}
        cancelLabel={zh ? '取消' : 'Cancel'}
        confirmLabel={remove}
        finalFocus={() => (trigger.current?.disabled ? fallbackRef.current : trigger.current)}
        onConfirm={() => {
          setConfirm(false)
          onDelete()
        }}
      />
    </>
  )
}

export function useFileSelection<T extends FileRow>(loaded: readonly T[]) {
  const [selecting, setSelecting] = useState(false)
  const [picked, setPicked] = useState(new Set<string>())
  const anchor = useRef<string | undefined>(undefined)
  const available = loaded.filter(file => !file.disabled)
  const selected = available.filter(file => picked.has(file.id))
  function selectAll(next: boolean) {
    if (next) setSelecting(true)
    anchor.current = undefined
    setPicked(new Set(next ? available.map(file => file.id) : []))
  }
  function exit() {
    setSelecting(false)
    selectAll(false)
  }
  function choose(file: FileRow, range: boolean) {
    if (file.disabled) return
    setSelecting(true)
    const next = new Set(picked)
    const start = available.findIndex(row => row.id === anchor.current)
    if (range && start >= 0) {
      const end = available.findIndex(row => row.id === file.id)
      for (const row of available.slice(Math.min(start, end), Math.max(start, end) + 1)) next.add(row.id)
    } else {
      if (!next.delete(file.id)) next.add(file.id)
      anchor.current = file.id
    }
    setPicked(next)
  }

  function forget(id: string) {
    if (anchor.current === id) anchor.current = undefined
    if (!picked.has(id)) return
    const next = new Set(picked)
    next.delete(id)
    setPicked(next)
  }
  return {
    selecting,
    setSelecting,
    available,
    selected,
    picked,
    selectAll,
    exit,
    choose,
    forget,
  }
}

export function FileSelectionSample({ zh, onAction }: Example) {
  const [loaded, setLoaded] = useState(initial)
  const [appended, setAppended] = useState(false)
  const { selecting, setSelecting, available, selected, picked, selectAll, exit, choose } =
    useFileSelection(loaded)
  const enter = useRef<HTMLButtonElement>(null)
  const allRef = useRef<HTMLElement>(null)
  const resetRef = useRef<HTMLButtonElement>(null)
  const focusBar = useRef(false)
  const actions = [
    [zh ? '查看详情' : 'View details', InfoIcon],
    [zh ? '重命名' : 'Rename', PencilSimpleIcon],
    [zh ? '移动到' : 'Move to', FolderOpenIcon],
    [zh ? '下载' : 'Download', ArrowDownIcon],
  ] as const
  const remove = zh ? '删除' : 'Delete'
  const reset = zh ? '重置示例' : 'Reset example'

  useLayoutEffect(() => {
    if (focusBar.current) {
      focusBar.current = false
      const target = selecting ? (available.length ? allRef.current : resetRef.current) : enter.current
      target?.focus({ preventScroll: true })
    }
  }, [selecting, picked, available.length])

  function keys(event: KeyboardEvent<HTMLDivElement>) {
    const target = event.target
    // Handle selection before incidental tooltips. Leave editors, portals and open menus alone.
    const selectKey =
      (event.ctrlKey || event.metaKey) && !event.altKey && !event.shiftKey && event.key.toLowerCase() === 'a'
    if (!selectKey && event.key !== 'Escape') return
    if (
      event.defaultPrevented ||
      !(target instanceof HTMLElement) ||
      !event.currentTarget.contains(target) ||
      target.closest('input,textarea,select,[contenteditable],a,[role="textbox"]') ||
      event.currentTarget.querySelector('[aria-expanded="true"]')
    )
      return
    if (event.key === 'Escape' && selecting) {
      event.preventDefault()
      focusBar.current = !target.closest('li')
      exit()
    } else if (
      selectKey &&
      available.length &&
      (target.closest('li') || target === allRef.current || target === enter.current)
    ) {
      event.preventDefault()
      focusBar.current = target === enter.current
      selectAll(true)
    }
  }

  return (
    <div className={styles.resources} onKeyDownCapture={keys}>
      <div className={styles.command}>
        {selecting ? (
          <SelectionBar
            locale={zh ? 'zh' : 'en'}
            selectedCount={selected.length}
            selectableCount={available.length}
            onSelectAllChange={selectAll}
            selectAllRef={allRef}
            onExit={() => {
              focusBar.current = true
              exit()
            }}
          >
            <BatchActions
              zh={zh}
              onAction={onAction}
              count={selected.length}
              fallbackRef={available.length ? allRef : resetRef}
              onClear={() => {
                focusBar.current = true
                selectAll(false)
              }}
              onDelete={() => {
                setLoaded(loaded.filter(file => !picked.has(file.id)))
                selectAll(false)
              }}
            />
          </SelectionBar>
        ) : (
          <div className={styles.browse} data-surface="subtle">
            <span>
              {zh
                ? '已加载 ' + loaded.length + ' 个项目'
                : loaded.length + (loaded.length === 1 ? ' item loaded' : ' items loaded')}
            </span>
            <Button
              ref={enter}
              size="sm"
              variant="ghost"
              onClick={() => {
                focusBar.current = true
                setSelecting(true)
              }}
            >
              {zh ? '选择' : 'Select'}
            </Button>
          </div>
        )}
      </div>
      <List aria-label={zh ? '图片文件' : 'Image files'}>
        {loaded.map(file => {
          const { name, bytes, date, src, disabled } = file
          const report = (action: string) => onAction(action + ' · ' + name)
          const checked = picked.has(file.id)
          return (
            <ListItem
              key={file.id}
              title={name}
              disabled={disabled}
              selection={
                <Checkbox
                  size="sm"
                  aria-label={(zh ? '选择 ' : 'Select ') + name}
                  disabled={disabled}
                  checked={checked}
                  onCheckedChange={(_, details) =>
                    choose(file, details.event instanceof MouseEvent && details.event.shiftKey)
                  }
                />
              }
              selected={checked}
              aria-pressed={selecting ? checked : undefined}
              leading={<img className={styles.thumb} width={28} height={28} src={src} alt="" />}
              onClick={event => {
                if (selecting || event.ctrlKey || event.metaKey || event.shiftKey)
                  choose(file, event.shiftKey)
                else report(zh ? '已打开' : 'Opened')
              }}
              metadata={
                <span className={styles.fileInfo}>
                  <span>{bytes}</span>
                  <time dateTime={date}>{date}</time>
                </span>
              }
              menu={{
                label: (zh ? '更多操作 ' : 'More actions for ') + name,
                children: (
                  <>
                    {actions.map(([label, Icon]) => (
                      <MenuItem key={label} icon={<Icon />} label={label} onClick={() => report(label)} />
                    ))}
                    <MenuSeparator />
                    <MenuItem
                      tone="danger"
                      icon={<TrashIcon />}
                      label={remove}
                      onClick={() => report(remove)}
                    />
                  </>
                ),
              }}
            />
          )
        })}
      </List>
      <div className={styles.footer}>
        <LoadMore
          shown={appended ? loaded.length : undefined}
          locale={zh ? 'zh' : 'en'}
          state={appended ? 'exhausted' : 'idle'}
          onLoadMore={() => {
            setLoaded([...loaded, ...files.slice(initial.length)])
            setAppended(true)
          }}
        />
        <Tooltip label={reset}>
          <IconButton
            ref={resetRef}
            aria-label={reset}
            size="sm"
            onClick={() => {
              exit()
              setLoaded(initial)
              setAppended(false)
            }}
          >
            <ArrowClockwiseIcon />
          </IconButton>
        </Tooltip>
      </div>
    </div>
  )
}
