import { useLayoutEffect, useRef, useState, type CSSProperties, type MouseEvent } from 'react'
import {
  ResourceMenu,
  ResourceCommands,
  useResourceRemoval,
  type ResourceEvents,
  type ResourceTarget,
} from './InspectorResourceMenu'
import { FolderIcon } from '@phosphor-icons/react/dist/csr/Folder'
import { ImageIcon } from '@phosphor-icons/react/dist/csr/Image'
import { bytes } from '../features/gallery/uploads/bytes'
import { ResourceToolbar, type ResourceHeaderProps } from './ResourceToolbar'
import { List, ListItem } from '../ui/display/List'
import { Checkbox } from '../ui/choices/Choices'
import { ScrollArea } from '../ui/components/ScrollArea'
import { EmptyState } from '../ui/feedback/States'
import { Submenu } from '../ui/floating/Menu'
import type { Preview } from './InspectorDetails'
import { images, type Resource } from './previews/inspectorResources'
import styles from './InspectorSample.module.scss'

type Props = ResourceHeaderProps & {
  onDetails: (target: ResourceTarget) => void
  onRemove: (id: string) => void
  active?: string
  onActive: (id?: string) => void
  docked: boolean
  show: Preview
}

export function InspectorResources({
  onDetails,
  onRemove,
  active,
  onActive,
  docked,
  show,
  ...header
}: Props) {
  const { zh, selection } = header
  const { available, selecting, selectAll, picked, choose, setSelecting, exit } = selection
  const viewport = useRef<HTMLDivElement>(null)
  const { onDelete, confirmation } = useResourceRemoval(zh, onRemove, viewport)
  const commands = { zh, selecting, show, onDetails, onDelete }
  const shortcutRef = useRef<HTMLButtonElement>(null)
  const [shortcut, setShortcut] = useState<ResourceTarget>()
  const single = available.find(row => row.id === active)
  const more = zh ? '项目操作' : 'Item actions'
  const [list, setList] = useState(false)
  const [thumb, setThumb] = useState(2)
  const enter = useRef<HTMLButtonElement>(null)
  const all = useRef<HTMLElement>(null)
  const transfer = useRef(false)
  const showList = list && available.length > 0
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
  function checkbox(item: Resource, media = false) {
    return (
      <Checkbox
        className={media ? styles.pick : undefined}
        size="sm"
        aria-label={(zh ? '选择 ' : 'Select ') + item.name}
        checked={picked.has(item.id)}
        onCheckedChange={(_, details) =>
          choose(item, details.event instanceof MouseEvent && details.event.shiftKey)
        }
      />
    )
  }
  function tile(item: Resource, events: ResourceEvents, span?: number) {
    const checked = picked.has(item.id)
    const current = !selecting && active === item.id
    const image = item.kind === 'image'
    return (
      <div
        key={item.id}
        className={image ? styles.tile : styles.folder}
        data-current={current || undefined}
        data-selected={checked || undefined}
        style={image ? ({ '--span': span } as CSSProperties) : undefined}
      >
        {checkbox(item, image)}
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
      <ResourceToolbar
        {...header}
        enter={enter}
        all={all}
        list={list}
        setList={setList}
        thumb={thumb}
        setThumb={setThumb}
        onSelection={next => {
          transfer.current = true
          if (next) setSelecting(true)
          else exit()
        }}
        moreRef={shortcutRef}
        onMore={() =>
          setShortcut(
            single && shortcutRef.current ? { item: single, button: shortcutRef.current } : undefined,
          )
        }
        resourceActions={
          shortcut && (
            <Submenu label={more + ' · ' + shortcut.item.name}>
              <ResourceCommands {...commands} target={shortcut} />
            </Submenu>
          )
        }
      />
      <ScrollArea ref={viewport} className={styles.content} label={zh ? '图片区域' : 'Images'}>
        {showList && (
          <div className={styles.resources} data-resources="">
            <List aria-label={zh ? '资源列表' : 'Resources'}>
              {available.map(item => (
                <ListItem
                  key={item.id}
                  title={item.name}
                  selection={checkbox(item)}
                  selected={picked.has(item.id)}
                  aria-pressed={selecting ? picked.has(item.id) : undefined}
                  onClick={event => activate(item, event)}
                  leading={item.kind === 'image' ? <ImageIcon /> : <FolderIcon />}
                  description={item.kind === 'image' ? item.added : item.created}
                  metadata={item.bytes !== undefined ? bytes(item.bytes, zh ? 'zh' : 'en') : undefined}
                />
              ))}
            </List>
          </div>
        )}
        {/* Keep local images mounted across view changes, outside the list's focus order. */}
        <div hidden={showList}>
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
                  <div
                    className={styles.grid}
                    style={{ '--thumb': [0.8, 1, 1.25][thumb - 1] } as CSSProperties}
                    onClick={clearGap}
                  >
                    {photos.map((item, index) => tile(item, events, images[index].span))}
                  </div>
                )}
                {!available.length && <EmptyState title={zh ? '没有匹配的项目' : 'No matching items'} />}
              </>
            )}
          />
        </div>
      </ScrollArea>
      {confirmation}
    </div>
  )
}
