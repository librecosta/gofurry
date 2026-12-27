import { useLayoutEffect, useRef, type CSSProperties, type ReactNode, type MouseEvent } from 'react'
import { EyeIcon } from '@phosphor-icons/react/dist/csr/Eye'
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
  selection,
  active,
  onActive,
  docked,
  show,
  toggle,
}: Props) {
  const { selected, available, selecting, selectAll, picked, choose, setSelecting, exit } = selection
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
  function tile(item: Resource) {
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
          className={styles.pick}
          size="sm"
          aria-label={(zh ? '选择 ' : 'Select ') + item.name}
          checked={checked}
          onCheckedChange={(_, details) =>
            choose(item, details.event instanceof MouseEvent && details.event.shiftKey)
          }
        />
        <button
          type="button"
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
          {current && <EyeIcon className={styles.eye} aria-hidden="true" size={16} />}
        </button>
      </div>
    )
  }
  function clear(event: MouseEvent<HTMLDivElement>) {
    if (!selecting && event.target === event.currentTarget) onActive()
  }
  return (
    <div
      className={styles.center}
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
                    toast.show({ message: (zh ? '演示 · ' : 'Demo · ') + label + ' · ' + selected.length })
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
        {toggle}
      </div>
      <ScrollArea className={styles.content} label={zh ? '图片区域' : 'Images'}>
        <div data-resources="" className={styles.resources} onClick={clear}>
          {!!folders.length && (
            <div className={styles.folders} onClick={clear}>
              {folders.map(tile)}
            </div>
          )}
          {!!photos.length && (
            <div className={styles.grid} onClick={clear}>
              {photos.map(tile)}
            </div>
          )}
          {!available.length && <EmptyState title={zh ? '没有匹配的项目' : 'No matching items'} />}
        </div>
      </ScrollArea>
    </div>
  )
}
