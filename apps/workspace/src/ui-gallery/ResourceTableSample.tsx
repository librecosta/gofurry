import { useEffect, useLayoutEffect, useRef, useState, type KeyboardEvent } from 'react'
import { ArrowClockwiseIcon } from '@phosphor-icons/react/dist/csr/ArrowClockwise'
import { CaretDownIcon } from '@phosphor-icons/react/dist/csr/CaretDown'
import { FolderIcon } from '@phosphor-icons/react/dist/csr/Folder'
import { MagnifyingGlassIcon } from '@phosphor-icons/react/dist/csr/MagnifyingGlass'
import { Button, IconButton } from '../ui/actions/Actions'
import { SegmentedControl } from '../ui/choices/SegmentedControl'
import { SelectionBar } from '../ui/display/SelectionBar'
import type { TableProps } from '../ui/display/Table'
import { InlineNotice } from '../ui/feedback/InlineNotice'
import { LoadingState } from '../ui/feedback/Loading'
import { LoadMore } from '../ui/feedback/LoadMore'
import { EmptyState, ErrorState } from '../ui/feedback/States'
import { useDelayedLoading } from '../ui/feedback/useDelayedLoading'
import { useToast } from '../ui/feedback/Toast'
import { Menu, MenuItem } from '../ui/floating/Menu'
import { Tooltip } from '../ui/floating/Tooltip'
import { PaginationBar } from '../ui/navigation/PaginationBar'
import { BatchActions, useFileSelection } from './FileSelectionSample'
import { resources, sortedFiles, TableFiles } from './TableFiles'
import { useSampleSort } from './useSampleSort'
import list from './ListSamples.module.scss'
import styles from './TableSamples.module.scss'

type Source = 'pages' | 'cursor'
type Preview =
  'ready' | 'loading' | 'empty' | 'noResults' | 'error' | 'retry' | 'refresh' | 'refreshFail' | 'stale'
type Append = 'idle' | 'loading' | 'failing' | 'error'
const batch = 15

export function ResourceTableSample({
  zh,
  size,
  renderTable,
}: {
  zh: boolean
  size: TableProps['size']
  renderTable: (table: React.ReactElement) => React.ReactNode
}) {
  const locale = zh ? 'zh' : 'en'
  const sort = useSampleSort(zh, 'date')
  const toast = useToast()
  const [source, setSource] = useState<Source>('pages')
  const [page, setPage] = useState(1)
  const [pageSize, setPageSize] = useState(batch)
  const [loaded, setLoaded] = useState(batch)
  const [append, setAppend] = useState<Append>('idle')
  const [preview, setPreview] = useState<Preview>('ready')
  const paged = source === 'pages'
  const refreshing = preview === 'refresh' || preview === 'refreshFail'
  const pending = preview === 'loading' || preview === 'retry' || refreshing
  const cue = useDelayedLoading(refreshing)
  const adding = append === 'loading' || append === 'failing'
  const showRows = preview === 'ready' || refreshing || preview === 'stale'
  const start = paged ? (page - 1) * pageSize : 0
  const rows = showRows ? sortedFiles(resources.slice(start, paged ? start + pageSize : loaded), sort) : []
  const selection = useFileSelection(rows)
  const { selecting, setSelecting, selected, available, selectAll, exit } = selection
  const scope = paged
    ? zh
      ? '全选当前页可选项目'
      : 'Select all eligible items on this page'
    : zh
      ? '全选已加载的项目'
      : 'Select all loaded items'
  const summary = paged ? (zh ? '当前页' : 'Current page') : zh ? '已加载' : 'Loaded'
  const enter = useRef<HTMLButtonElement>(null)
  const all = useRef<HTMLElement>(null)
  const root = useRef<HTMLDivElement>(null)
  const focusBar = useRef(false)
  const retry = zh ? '重试' : 'Retry'
  const resetLabel = zh ? '重置示例' : 'Reset example'
  const demo = zh ? '模拟状态' : 'Simulate'
  const notify = (message: string) =>
    toast.show({ id: 'resource', message: (zh ? '演示 · ' : 'Demo · ') + message })

  useEffect(() => {
    if (!pending) return
    const timer = window.setTimeout(() => {
      if (preview === 'retry' && root.current?.querySelector('tbody :focus')) focusBar.current = true
      setPreview(preview === 'refreshFail' ? 'stale' : 'ready')
    }, 1200)
    return () => window.clearTimeout(timer)
  }, [preview, pending])
  useEffect(() => {
    if (!adding) return
    const timer = window.setTimeout(() => {
      if (append === 'loading') setLoaded(n => Math.min(resources.length, n + batch))
      setAppend(append === 'failing' ? 'error' : 'idle')
    }, 600)
    return () => window.clearTimeout(timer)
  }, [append, adding])
  useLayoutEffect(() => {
    if (!focusBar.current) return
    focusBar.current = false
    const target = selecting ? all.current : enter.current
    target?.focus({ preventScroll: true })
  })

  function changePage(value: number) {
    exit()
    setPage(value)
    root.current?.querySelector('[data-axis="both"] > [role="region"]')?.scrollTo(0, 0)
  }
  function replace(next: Preview, mode = source) {
    changePage(1)
    setSource(mode)
    setLoaded(batch)
    setAppend('idle')
    setPreview(next)
  }
  function reset() {
    replace('ready', 'pages')
    setPageSize(batch)
    sort.reset()
  }
  function leave() {
    focusBar.current = true
    exit()
  }
  function keys(event: KeyboardEvent<HTMLDivElement>) {
    const target = event.target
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
      if (target.closest('table')) exit()
      else leave()
    } else if (
      !pending &&
      available.length &&
      (event.ctrlKey || event.metaKey) &&
      !event.altKey &&
      !event.shiftKey &&
      event.key.toLowerCase() === 'a' &&
      (target.closest('table button,table [role="checkbox"]') ||
        target === enter.current ||
        target === all.current)
    ) {
      event.preventDefault()
      focusBar.current = target === enter.current
      selectAll(true)
    }
  }
  const retrying = preview === 'retry'
  const state =
    preview === 'error' || retrying ? (
      <ErrorState
        title={zh ? '无法加载文件' : 'Could not load files'}
        live="polite"
        actions={
          <Button loading={retrying} onClick={() => setPreview('retry')}>
            {retry}
          </Button>
        }
      />
    ) : preview === 'noResults' ? (
      <EmptyState
        title={zh ? '没有符合条件的文件' : 'No matching files'}
        icon={<MagnifyingGlassIcon />}
        actions={
          <Button
            onClick={() => {
              focusBar.current = true
              replace('ready')
            }}
          >
            {zh ? '清除筛选' : 'Clear filters'}
          </Button>
        }
      />
    ) : preview === 'empty' ? (
      <EmptyState title={zh ? '文件夹为空' : 'This folder is empty'} icon={<FolderIcon />} />
    ) : null
  return (
    <div className={styles.resources} ref={root} onKeyDownCapture={keys}>
      <div className={styles.tools}>
        <SegmentedControl
          size="sm"
          aria-label={zh ? '数据来源' : 'Data source'}
          value={source}
          onValueChange={value => replace('ready', value)}
          options={[
            { value: 'pages', label: zh ? '数字分页' : 'Pages' },
            { value: 'cursor', label: zh ? '追加加载' : 'Load more' },
          ]}
        />
        {cue && <LoadingState label={zh ? '正在刷新' : 'Refreshing'} hideLabel />}
        <Menu
          label={demo}
          align="end"
          trigger={
            <Button variant="ghost" size="sm" trailingIcon={<CaretDownIcon />}>
              {demo}
            </Button>
          }
        >
          <MenuItem label={zh ? '首次加载' : 'Initial load'} onClick={() => replace('loading')} />
          <MenuItem label={zh ? '空文件夹' : 'Empty folder'} onClick={() => replace('empty')} />
          <MenuItem label={zh ? '筛选无结果' : 'No results'} onClick={() => replace('noResults')} />
          <MenuItem label={zh ? '首次加载失败' : 'Initial error'} onClick={() => replace('error')} />
          <MenuItem
            label={zh ? '局部刷新' : 'Refresh'}
            disabled={!showRows || pending || adding}
            onClick={() => setPreview('refresh')}
          />
          <MenuItem
            label={zh ? '刷新失败' : 'Refresh error'}
            disabled={!showRows || pending || adding}
            onClick={() => setPreview('refreshFail')}
          />
          {!paged && (
            <MenuItem
              label={zh ? '追加失败' : 'Append error'}
              disabled={preview !== 'ready' || adding || loaded >= resources.length}
              onClick={() => setAppend('failing')}
            />
          )}
        </Menu>
        <Tooltip label={resetLabel}>
          <IconButton aria-label={resetLabel} size="sm" onClick={reset}>
            <ArrowClockwiseIcon />
          </IconButton>
        </Tooltip>
      </div>
      <div className={list.command + ' ' + styles.command}>
        {selecting ? (
          <SelectionBar
            locale={locale}
            selectedCount={selected.length}
            selectableCount={available.length}
            onSelectAllChange={selectAll}
            selectAllLabel={scope}
            selectAllRef={all}
            onExit={leave}
          >
            <BatchActions
              zh={zh}
              onAction={notify}
              count={selected.length}
              fallbackRef={all}
              disabled={refreshing}
              onClear={() => {
                focusBar.current = true
                selectAll(false)
              }}
              onDelete={() => {
                notify((zh ? '删除 ' : 'Delete ') + selected.length)
                selectAll(false)
              }}
            />
          </SelectionBar>
        ) : (
          <div className={list.browse} data-surface="subtle">
            <span>
              {showRows ? summary + ' · ' + rows.length + (zh ? ' 项' : ' items') : zh ? '文件资源' : 'Files'}
            </span>
            <Button
              ref={enter}
              size="sm"
              variant="ghost"
              disabled={!available.length}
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
      {preview === 'stale' && (
        <InlineNotice
          tone="error"
          live="polite"
          action={{
            label: retry,
            onClick: () => {
              focusBar.current = true
              setPreview('refresh')
            },
          }}
        >
          {zh ? '刷新失败，仍显示上次的内容。' : 'Refresh failed. Previous files are still shown.'}
        </InlineNotice>
      )}

      {renderTable(
        <TableFiles
          {...{ zh, size, sort, rows, selection, scope, state }}
          busy={pending}
          loading={preview === 'loading'}
        />,
      )}
      {showRows &&
        (paged ? (
          <PaginationBar
            locale={locale}
            summary="range"
            size="sm"
            disabled={pending}
            total={resources.length}
            page={page}
            pageSize={pageSize}
            pageSizes={[10, 15, 30]}
            onPageChange={changePage}
            onPageSizeChange={n => {
              setPageSize(n)
              changePage(1)
            }}
          />
        ) : (
          <LoadMore
            locale={locale}
            shown={loaded}
            disabled={pending || preview === 'stale'}
            state={
              loaded === resources.length
                ? 'exhausted'
                : adding
                  ? 'loading'
                  : append === 'error'
                    ? 'error'
                    : 'idle'
            }
            onLoadMore={() => setAppend('loading')}
          />
        ))}
    </div>
  )
}
