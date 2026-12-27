import { useLayoutEffect, useRef, useState, type ReactNode, type RefObject } from 'react'
import { CheckSquareIcon } from '@phosphor-icons/react/dist/csr/CheckSquare'
import { DotsThreeIcon } from '@phosphor-icons/react/dist/csr/DotsThree'
import { FolderOpenIcon } from '@phosphor-icons/react/dist/csr/FolderOpen'
import { FolderPlusIcon } from '@phosphor-icons/react/dist/csr/FolderPlus'
import { ListIcon } from '@phosphor-icons/react/dist/csr/List'
import { SortAscendingIcon } from '@phosphor-icons/react/dist/csr/SortAscending'
import { SquaresFourIcon } from '@phosphor-icons/react/dist/csr/SquaresFour'
import { TagIcon } from '@phosphor-icons/react/dist/csr/Tag'
import { UploadSimpleIcon } from '@phosphor-icons/react/dist/csr/UploadSimple'
import { Button } from '../ui/actions/Actions'
import { ButtonGroup } from '../ui/actions/ButtonGroup'
import { PageHeader, Toolbar, ToolbarGroup } from '../ui/components/PageHeader'
import { SelectionBar } from '../ui/display/SelectionBar'
import { SearchField } from '../ui/fields/SearchField'
import { Menu, MenuItem, MenuRadioGroup, MenuRadioItem, MenuSeparator, Submenu } from '../ui/floating/Menu'
import { useToast } from '../ui/feedback/Toast'
import {
  ResourceDialog,
  ResourceFilter,
  ResourceChips,
  ThumbnailSize,
  ToolIcon,
  sizeLabels,
  type PageAction,
} from './ResourceControls'
import { orders, type Order, type ResourceQuery } from './previews/useResourceQuery'
import type { useFileSelection } from './FileSelectionSample'
import type { Resource } from './previews/inspectorResources'
import styles from './ResourceToolbar.module.scss'

type ViewProps = {
  list: boolean
  setList: (list: boolean) => void
}
export type ResourceHeaderProps = {
  title: string
  query: ResourceQuery
  zh: boolean
  layout: 'single' | 'double'
  selection: ReturnType<typeof useFileSelection<Resource>>
  createFolder: (name: string) => void
  toggle: ReactNode
}

function SortOptions({ zh, query }: { zh: boolean; query: ResourceQuery }) {
  return (
    <MenuRadioGroup value={query.order} onValueChange={key => query.setOrder(key as Order)}>
      {Object.entries(orders).map(([id, labels]) => (
        <MenuRadioItem key={id} value={id} label={labels[zh ? 0 : 1]} />
      ))}
    </MenuRadioGroup>
  )
}

function ViewOptions({
  zh,
  list,
  setList,
  compact,
}: {
  zh: boolean
  compact: boolean
} & ViewProps) {
  const view = zh ? '视图' : 'View'
  const grid = zh ? '网格视图' : 'Grid view'
  const rows = zh ? '列表视图' : 'List view'
  if (compact)
    return (
      <Submenu label={view}>
        <MenuRadioGroup value={list ? 'list' : 'grid'} onValueChange={key => setList(key === 'list')}>
          <MenuRadioItem value="grid" label={grid} />
          <MenuRadioItem value="list" label={rows} />
        </MenuRadioGroup>
      </Submenu>
    )
  return (
    <ButtonGroup variant="secondary" aria-label={view}>
      <ToolIcon aria-label={grid} aria-pressed={!list} onClick={() => setList(false)}>
        <SquaresFourIcon />
      </ToolIcon>
      <ToolIcon aria-label={rows} aria-pressed={list} onClick={() => setList(true)}>
        <ListIcon />
      </ToolIcon>
    </ButtonGroup>
  )
}

function BatchTools({
  zh,
  selection,
  all,
  exit,
  compact,
  children,
}: Pick<ResourceHeaderProps, 'zh' | 'selection'> & {
  all: RefObject<HTMLElement | null>
  exit: () => void
  compact: boolean
  children: ReactNode
}) {
  const count = selection.selected.length
  const toast = useToast()
  const actions = zh ? '批量操作' : 'Batch actions'
  const batch = [
    { label: zh ? '移动' : 'Move', icon: <FolderOpenIcon /> },
    { label: zh ? '标签' : 'Tags', icon: <TagIcon /> },
  ]
  const simulate = (label: string) =>
    toast.show({ message: (zh ? '演示 · ' : 'Demo · ') + label + ' · ' + count })
  return (
    <div className={styles.batch}>
      <SelectionBar
        locale={zh ? 'zh' : 'en'}
        selectedCount={count}
        selectableCount={selection.available.length}
        onSelectAllChange={selection.selectAll}
        selectAllRef={all}
        onExit={exit}
      >
        {!compact &&
          batch.map(({ label, icon }) => (
            <Button
              size="sm"
              key={label}
              icon={icon}
              variant="ghost"
              disabled={!count}
              onClick={() => simulate(label)}
            >
              {label}
            </Button>
          ))}
        <Menu
          label={actions}
          align="end"
          trigger={
            <ToolIcon size="sm" aria-label={actions}>
              <DotsThreeIcon weight="bold" />
            </ToolIcon>
          }
        >
          {compact &&
            batch.map(({ label, icon }) => (
              <MenuItem
                key={label}
                icon={icon}
                label={label}
                disabled={!count}
                onClick={() => simulate(label)}
              />
            ))}
          <MenuItem
            label={zh ? '清空选择' : 'Clear selection'}
            disabled={!count}
            onClick={() => {
              selection.selectAll(false)
              all.current?.focus({ preventScroll: true })
            }}
          />
          <MenuSeparator />
          {children}
        </Menu>
      </SelectionBar>
    </div>
  )
}

// Bucket the canvas once for commands that move into portalled menus.
// Resizing the inspector within a bucket only changes CSS layout.
function useToolbarWidth() {
  const band = useRef<HTMLDivElement>(null)
  const [width, setWidth] = useState(0)
  useLayoutEffect(() => {
    const observer = new ResizeObserver(([entry]) => {
      const width = entry.contentRect.width
      setWidth([1160, 1000, 860, 800, 700, 560, 480, 400].find(min => width >= min) ?? 0)
    })
    observer.observe(band.current!)
    return () => observer.disconnect()
  }, [])
  return { band, width }
}

export function ResourceToolbar({
  title,
  zh,
  layout,
  query,
  selection,
  toggle,
  createFolder,
  list,
  setList,
  thumb,
  setThumb,
  enter,
  all,
  onSelection,
  moreRef,
  onMore,
  resourceActions,
}: ResourceHeaderProps &
  ViewProps & {
    thumb: number
    setThumb: (size: number) => void
    enter: RefObject<HTMLButtonElement | null>
    all: RefObject<HTMLElement | null>
    onSelection: (next: boolean) => void
    moreRef: RefObject<HTMLButtonElement | null>
    onMore: () => void
    resourceActions?: ReactNode
  }) {
  const { width, band } = useToolbarWidth()
  const inline = layout === 'single' && width >= 560
  const showFolder = width >= (inline ? 1000 : 400)
  const showView = width >= (inline ? 800 : 560)
  const showSize = width >= (inline ? 860 : 560)
  const showSort = width >= (inline ? 700 : 480)
  const fullSort = width >= (inline ? 1160 : 860)
  const fullLabels = width >= (inline ? 1000 : 800)
  const { selecting, available } = selection
  const search = useRef<HTMLInputElement>(null)
  const origin = useRef<HTMLButtonElement>(null)
  const [action, setAction] = useState<PageAction>('upload')
  const [dialogOpen, setDialogOpen] = useState(false)
  const toast = useToast()
  const more = zh ? '更多操作' : 'More actions'
  const upload = zh ? '上传图片' : 'Upload images'
  const folder = zh ? '新建文件夹' : 'New folder'
  const tags = zh ? '管理标签' : 'Manage tags'
  const select = zh ? '选择' : 'Select'
  const sort = zh ? '排序' : 'Sort'
  const current = orders[query.order][zh ? 0 : 1]
  const sortName = sort + ' · ' + current
  const showDialog = (action: PageAction, button: HTMLButtonElement | null) => {
    origin.current = button
    setAction(action)
    setDialogOpen(true)
  }
  const pageActions = !selecting && (
    <>
      {showFolder &&
        (width >= (inline ? 1160 : 560) ? (
          <Button icon={<FolderPlusIcon />} onClick={e => showDialog('folder', e.currentTarget)}>
            {folder}
          </Button>
        ) : (
          <ToolIcon aria-label={folder} onClick={e => showDialog('folder', e.currentTarget)}>
            <FolderPlusIcon />
          </ToolIcon>
        ))}
      {inline && width < 700 ? (
        <ToolIcon variant="primary" aria-label={upload} onClick={e => showDialog('upload', e.currentTarget)}>
          <UploadSimpleIcon />
        </ToolIcon>
      ) : (
        <Button
          variant="primary"
          icon={<UploadSimpleIcon />}
          onClick={e => showDialog('upload', e.currentTarget)}
        >
          {upload}
        </Button>
      )}
    </>
  )
  const sortMenu = (
    <Submenu label={sortName}>
      <SortOptions query={query} zh={zh} />
    </Submenu>
  )
  const viewMenu = <ViewOptions zh={zh} list={list} setList={setList} compact />
  const selectProps = { ref: enter, disabled: !available.length, onClick: () => onSelection(true) }
  return (
    <div ref={band} className={styles.band}>
      <div className={styles.rows} data-inline={inline || undefined}>
        <PageHeader title={title} count={query.count} actions={!inline && pageActions} />
        <Toolbar className={styles.tools} label={zh ? '资源工具' : 'Resource tools'}>
          {selecting ? (
            <BatchTools
              zh={zh}
              selection={selection}
              all={all}
              compact={width < (inline ? 700 : 480)}
              exit={() => onSelection(false)}
            >
              {sortMenu}
              {viewMenu}
            </BatchTools>
          ) : (
            <>
              <ToolbarGroup className={styles.query}>
                <SearchField
                  ref={search}
                  className={styles.search}
                  hideLabel
                  label={zh ? '搜索图片或文件夹' : 'Search images or folders'}
                  placeholder={zh ? '搜索图片' : 'Search images'}
                  value={query.search}
                  onValueChange={query.setSearch}
                  clearLabel={zh ? '清空搜索' : 'Clear search'}
                />
                <ResourceFilter zh={zh} query={query} compact={width < (inline ? 860 : 700)} />
                {showSort && (
                  <Menu
                    label={sort}
                    trigger={
                      fullSort ? (
                        <Button variant="ghost" icon={<SortAscendingIcon />} aria-label={sortName}>
                          {current}
                        </Button>
                      ) : (
                        <ToolIcon aria-label={sortName}>
                          <SortAscendingIcon />
                        </ToolIcon>
                      )
                    }
                  >
                    <SortOptions query={query} zh={zh} />
                  </Menu>
                )}
              </ToolbarGroup>
              <ToolbarGroup className={styles.toolsEnd}>
                {showView && <ViewOptions zh={zh} list={list} setList={setList} compact={false} />}
                {showSize && !list && <ThumbnailSize zh={zh} value={thumb} onChange={setThumb} />}
                {fullLabels ? (
                  <Button variant="ghost" icon={<CheckSquareIcon />} {...selectProps}>
                    {select}
                  </Button>
                ) : (
                  <ToolIcon aria-label={select} {...selectProps}>
                    <CheckSquareIcon />
                  </ToolIcon>
                )}
                {inline && pageActions}
                <Menu
                  align="end"
                  label={more}
                  onOpenChange={open => {
                    if (open) onMore()
                  }}
                  trigger={
                    <ToolIcon ref={moreRef} aria-label={more}>
                      <DotsThreeIcon weight="bold" />
                    </ToolIcon>
                  }
                >
                  {!showSort && sortMenu}
                  {!showView && viewMenu}
                  {!showSize && !list && (
                    <Submenu label={zh ? '缩略图尺寸' : 'Thumbnail size'}>
                      <MenuRadioGroup value={String(thumb)} onValueChange={n => setThumb(Number(n))}>
                        {sizeLabels(zh).map((name, i) => (
                          <MenuRadioItem label={name} key={name} value={String(i + 1)} />
                        ))}
                      </MenuRadioGroup>
                    </Submenu>
                  )}
                  {!showFolder && (
                    <MenuItem
                      label={folder}
                      icon={<FolderPlusIcon />}
                      onClick={() => showDialog('folder', moreRef.current)}
                    />
                  )}
                  <MenuItem
                    label={tags}
                    icon={<TagIcon />}
                    onClick={() => toast.show({ message: zh ? '演示 · 管理标签' : 'Demo · Manage tags' })}
                  />
                  {resourceActions}
                </Menu>
              </ToolbarGroup>
            </>
          )}
          {toggle}
        </Toolbar>
      </div>
      <ResourceChips
        zh={zh}
        query={query}
        search={search}
        disabled={selecting}
        limit={width >= 800 ? 3 : width >= 560 ? 2 : 1}
      />
      <ResourceDialog
        action={action}
        open={dialogOpen}
        onClose={() => setDialogOpen(false)}
        zh={zh}
        origin={origin}
        createFolder={createFolder}
      />
    </div>
  )
}
