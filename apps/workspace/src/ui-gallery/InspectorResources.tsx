import { useLayoutEffect, useRef, useState, type CSSProperties, type ReactNode, type MouseEvent } from 'react'
import {
  ResourceMenu,
  ResourceCommands,
  useResourceRemoval,
  type ResourceEvents,
  type ResourceTarget,
} from './InspectorResourceMenu'
import { FolderIcon } from '@phosphor-icons/react/dist/csr/Folder'
import { DotsThreeIcon } from '@phosphor-icons/react/dist/csr/DotsThree'
import { Button, IconButton } from '../ui/actions/Actions'
import { Checkbox } from '../ui/choices/Choices'
import { ScrollArea } from '../ui/components/ScrollArea'
import { SelectionBar } from '../ui/display/SelectionBar'
import { EmptyState } from '../ui/feedback/States'
import { useToast } from '../ui/feedback/Toast'
import { SearchField } from '../ui/fields/SearchField'
import { Menu, MenuItem, MenuSeparator } from '../ui/floating/Menu'
import type { useFileSelection } from './FileSelectionSample'
import type { Preview } from './InspectorDetails'
import type { Resource } from './previews/inspectorResources'
import styles from './InspectorSample.module.scss'

type Props = {
  zh: boolean
  title: string
  query: string
  onQuery: (text: string) => void
  selection: ReturnType<typeof useFileSelection<Resource>>
  feedback: 'dimmed' | 'inset'
  onDetails: (target: ResourceTarget) => void
  onRemove: (id: string) => void
  active?: string
  onActive: (id?: string) => void
  docked: boolean
  show: Preview
  toggle: ReactNode
}

export function InspectorResources({
  zh,
  title,
  query,
  onQuery,
  feedback,
  onDetails,
  onRemove,
  selection,
  active,
  onActive,
  docked,
  show,
  toggle,
}: Props) {
  const { selected, available, selecting, selectAll, picked, choose, setSelecting, exit } = selection
  const viewport = useRef<HTMLDivElement>(null)
  const { onDelete, confirmation } = useResourceRemoval(zh, onRemove, viewport)
  const commands = { zh, selecting, show, onDetails, onDelete }
  const shortcutRef = useRef<HTMLButtonElement>(null)
  const [shortcut, setShortcut] = useState<ResourceTarget>()
  const single = available.find(row => row.id === active)
  const more = zh ? '项目操作' : 'Item actions'
  const search = zh ? '搜索图片或文件夹' : 'Search images or folders'
  const enter = useRef<HTMLButtonElement>(null)
  const all = useRef<HTMLElement>(null)
  const transfer = useRef(false)
  const toast = useToast()
  const actions = zh ? '批量操作' : 'Batch actions'
  const folders = available.filter(row => row.kind === 'folder')
  const photos = available.filter(row => row.kind === 'image')
  useLayoutEffect(() => {
    if (!transfer.current) return
    transfer.current = false
    const next = selecting ? all : enter
    next.current?.focus({ preventScroll: true })
  }, [selecting])

  function activate(item: Resource, event: MouseEvent<HTMLButtonElement>) {
    if (selecting || event.metaKey || event.ctrlKey || event.shiftKey) {
      choose(item, event.shiftKey)
      return
    }
    onActive(item.id)
    if (item.kind === 'image' && !docked) show(item, event.currentTarget)
  }
  function tile(item: Resource, events: ResourceEvents) {
    const checked = picked.has(item.id)
    const current = !selecting && active === item.id
    const image = item.kind === 'image'
    return (
      <div
        key={item.id}
        className={image ? styles.tile : styles.folder}
        data-current={current || undefined}
        data-selected={checked || undefined}
        style={image ? ({ '--span': item.span } as CSSProperties) : undefined}
      >
        <Checkbox
          className={image ? styles.pick : undefined}
          size="sm"
          aria-label={(zh ? '选择 ' : 'Select ') + item.name}
          checked={checked}
          onCheckedChange={(_, details) =>
            choose(item, details.event instanceof MouseEvent && details.event.shiftKey)
          }
        />
        <button
          {...events}
          type="button"
          data-resource={item.id}
          className={styles.resource}
          aria-label={item.name}
          aria-current={current || undefined}
          aria-pressed={selecting ? checked : undefined}
          onClick={event => activate(item, event)}
          onDoubleClick={event => {
            if (image && docked && !selecting && !event.ctrlKey && !event.metaKey && !event.shiftKey)
              show(item, event.currentTarget)
          }}
        >
          {image ? (
            <img src={item.src} alt="" width={item.width} height={item.height} draggable={false} />
          ) : (
            <>
              <FolderIcon size={18} aria-hidden="true" />
              <span>{item.name}</span>
            </>
          )}
        </button>
      </div>
    )
  }
  function clear() {
    if (!selecting) onActive()
  }
  function clearGap(event: MouseEvent<HTMLDivElement>) {
    if (event.target === event.currentTarget) clear()
  }
  return (
    <div
      className={styles.center}
      data-feedback={feedback}
      data-selecting={selecting || undefined}
      data-surface="canvas"
      onKeyDown={event => {
        if (event.defaultPrevented || !event.currentTarget.contains(event.target as Node)) return
        if (event.key === 'Escape' && selecting) {
          event.preventDefault()
          transfer.current = !!(event.target as Element).closest('[role=group]')
          exit()
        } else if (
          (event.ctrlKey || event.metaKey) &&
          !event.altKey &&
          event.key.toLowerCase() === 'a' &&
          (event.target === enter.current ||
            event.target === all.current ||
            (event.target as Element).closest('[data-resources]'))
        ) {
          event.preventDefault()
          transfer.current = event.target === enter.current
          selectAll(true)
        }
      }}
    >
      <div className={styles.toolbar}>
        {selecting ? (
          <SelectionBar
            locale={zh ? 'zh' : 'en'}
            selectedCount={selected.length}
            selectableCount={available.length}
            onSelectAllChange={selectAll}
            selectAllRef={all}
            onExit={() => {
              transfer.current = true
              exit()
            }}
          >
            <Menu
              label={actions}
              align="end"
              trigger={
                <IconButton size="sm" disabled={!selected.length} aria-label={actions}>
                  <DotsThreeIcon weight="bold" />
                </IconButton>
              }
            >
              {[zh ? '移动' : 'Move', zh ? '标签' : 'Tags'].map(label => (
                <MenuItem
                  key={label}
                  label={label}
                  onClick={() =>
                    toast.show({
                      message: (zh ? '演示 · ' : 'Demo · ') + label + ' · ' + selected.length,
                    })
                  }
                />
              ))}
              <MenuSeparator />
              <MenuItem
                label={zh ? '清空选择' : 'Clear selection'}
                onClick={() => {
                  selectAll(false)
                  all.current?.focus({ preventScroll: true })
                }}
              />
            </Menu>
          </SelectionBar>
        ) : (
          <>
            <h2>{title}</h2>
            <span>{photos.length}</span>
            <SearchField
              className={styles.search}
              size="sm"
              hideLabel
              label={search}
              placeholder={zh ? '搜索' : 'Search'}
              value={query}
              onValueChange={onQuery}
              clearLabel={zh ? '清空搜索' : 'Clear search'}
            />
            <Button
              ref={enter}
              size="sm"
              variant="ghost"
              disabled={!available.length}
              onClick={() => {
                transfer.current = true
                setSelecting(true)
              }}
            >
              {zh ? '选择' : 'Select'}
            </Button>
          </>
        )}
        {!selecting && (
          <Menu
            label={more}
            align="end"
            onOpenChange={open => {
              if (open && single && shortcutRef.current)
                setShortcut({ item: single, button: shortcutRef.current })
            }}
            trigger={
              <IconButton
                ref={shortcutRef}
                aria-label={single ? more + ' · ' + single.name : more}
                disabled={!single}
                className={styles.touchMenu}
              >
                <DotsThreeIcon weight="bold" />
              </IconButton>
            }
          >
            {shortcut && <ResourceCommands {...commands} target={shortcut} />}
          </Menu>
        )}
        {toggle}
      </div>
      <ScrollArea ref={viewport} className={styles.content} label={zh ? '图片区域' : 'Images'}>
        <ResourceMenu
          clear={clear}
          items={available}
          commands={commands}
          renderRows={events => (
            <>
              {!!folders.length && (
                <div className={styles.folders} onClick={clearGap}>
                  {folders.map(item => tile(item, events))}
                </div>
              )}
              {!!photos.length && (
                <div className={styles.grid} onClick={clearGap}>
                  {photos.map(item => tile(item, events))}
                </div>
              )}
              {!available.length && <EmptyState title={zh ? '没有匹配的项目' : 'No matching items'} />}
            </>
          )}
        />
      </ScrollArea>
      {confirmation}
    </div>
  )
}
