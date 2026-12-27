import { type CSSProperties, useId, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { ArrowsOutSimpleIcon } from '@phosphor-icons/react/dist/csr/ArrowsOutSimple'
import { ArrowsInSimpleIcon } from '@phosphor-icons/react/dist/csr/ArrowsInSimple'
import { ImagesSquareIcon } from '@phosphor-icons/react/dist/csr/ImagesSquare'
import { SquaresFourIcon } from '@phosphor-icons/react/dist/csr/SquaresFour'
import { SidebarSimpleIcon } from '@phosphor-icons/react/dist/csr/SidebarSimple'
import { SunIcon } from '@phosphor-icons/react/dist/csr/Sun'
import { MoonIcon } from '@phosphor-icons/react/dist/csr/Moon'
import symbol from '../assets/symbol.svg'
import type { Theme } from '../i18n/preferences'
import { IconButton } from '../ui/actions/Actions'
import { SegmentedControl } from '../ui/choices/SegmentedControl'
import { inspectorWidths } from '../ui/components/Inspector'
import { ScrollArea } from '../ui/components/ScrollArea'
import { EmptyState } from '../ui/feedback/States'
import { ToastProvider } from '../ui/feedback/Toast'
import { SearchField } from '../ui/fields/SearchField'
import { Tooltip } from '../ui/floating/Tooltip'
import { Breadcrumb } from '../ui/navigation/Breadcrumb'
import { NavGroup, NavItem, NavSeparator, SidebarNavigation } from '../ui/navigation/SidebarNavigation'
import { Tree } from '../ui/navigation/Tree'
import { filename, InspectorDetails } from './InspectorDetails'
import { photos } from './previews/photos'
import { directories, directoryModel, initialBranches } from './treeDirectories'
import styles from './InspectorSample.module.scss'

type SampleProps = {
  zh: boolean
  full: boolean
  onFullChange: (full: boolean) => void
  theme: Theme
  onThemeChange: (theme: Theme) => void
}

const images = [
  [0, 5],
  [1, 3],
  [2, 4],
  [4, 2],
  [12, 3],
  [5, 4],
  [7, 3],
  [6, 5],
  [13, 2],
  [10, 5],
  [8, 6],
  [11, 6],
  [3, 4],
  [15, 4],
  [14, 4],
].map(([index, span]) => ({ ...photos[index], span, label: index === 0 ? filename : photos[index].name }))

// Observe the space left by the sidebar. A temporary constraint never writes to the preferred width.
const minimumCanvas = 560
function WorkArea({ zh, title, surface }: { zh: boolean; title: string; surface: 'canvas' | 'shell' }) {
  const work = useRef<HTMLDivElement>(null)
  const trigger = useRef<HTMLButtonElement>(null)
  const panel = useId()
  const [open, setOpen] = useState(true)
  const [available, setAvailable] = useState<number>()
  const [query, setQuery] = useState('')
  useLayoutEffect(() => {
    const observer = new ResizeObserver(([entry]) => setAvailable(Math.floor(entry.contentRect.width)))
    observer.observe(work.current!)
    return () => observer.disconnect()
  }, [])
  const maxWidth = Math.min(inspectorWidths.max, (available ?? 0) - minimumCanvas)
  const fits = maxWidth >= inspectorWidths.min
  const visible = open && fits
  const toggle =
    !fits && open
      ? zh
        ? '取消自动恢复属性面板'
        : 'Cancel restoring inspector'
      : open
        ? zh
          ? '关闭属性面板'
          : 'Close inspector'
        : zh
          ? '打开属性面板'
          : 'Open inspector'
  const search = zh ? '搜索图片' : 'Search images'
  const filter = query.trim().toLowerCase()
  const rows = images.filter(item => item.label.toLowerCase().includes(filter))
  return (
    <div ref={work} className={styles.work}>
      <div className={styles.center} data-surface="canvas">
        <div className={styles.toolbar}>
          <h2>{title}</h2>
          <span>{rows.length}</span>
          <SearchField
            className={styles.search}
            size="sm"
            hideLabel
            label={search}
            placeholder={search}
            value={query}
            onValueChange={setQuery}
            clearLabel={zh ? '清空搜索' : 'Clear search'}
          />
          <Tooltip label={toggle}>
            <IconButton
              ref={trigger}
              aria-label={toggle}
              aria-expanded={visible}
              aria-controls={visible ? panel : undefined}
              onClick={() => setOpen(!open)}
              className={styles.toggle}
            >
              <SidebarSimpleIcon weight={visible ? 'duotone' : 'regular'} />
            </IconButton>
          </Tooltip>
        </div>
        {available !== undefined && open && !fits && (
          <p className={styles.hint} role="status">
            {zh
              ? '空间不足，属性面板将在宽度足够时恢复。'
              : 'The inspector will return when there is enough space.'}
          </p>
        )}
        <ScrollArea className={styles.content} label={zh ? '图片区域' : 'Images'}>
          {rows.length ? (
            <div className={styles.grid}>
              {rows.map(({ name, label, span, src, width, height }) => (
                <img
                  key={name}
                  alt={label}
                  width={width}
                  height={height}
                  src={src}
                  draggable={false}
                  style={{ '--span': span } as CSSProperties}
                  data-current={name === 'summit' || undefined}
                />
              ))}
            </div>
          ) : (
            <EmptyState title={zh ? '没有找到匹配的图片' : 'No matching images'} />
          )}
        </ScrollArea>
      </div>
      <InspectorDetails
        zh={zh}
        open={visible}
        onOpenChange={setOpen}
        triggerRef={trigger}
        id={panel}
        maxWidth={maxWidth}
        surface={surface}
      />
    </div>
  )
}

export function InspectorSample({ zh, full, onFullChange, theme, onThemeChange }: SampleProps) {
  const [surface, setSurface] = useState<'canvas' | 'shell'>('canvas')
  const [sidebarCollapsed, setSidebarCollapsed] = useState<boolean>()
  const [current, setCurrent] = useState('gallery')
  const [expanded, setExpanded] = useState(new Set(initialBranches))
  const model = useMemo(() => directoryModel(directories, zh), [zh])
  const collapsed = sidebarCollapsed ?? !full
  const dark = theme === 'dark' || (theme === 'system' && matchMedia('(prefers-color-scheme: dark)').matches)
  const appearance = dark ? (zh ? '切换至亮色' : 'Switch to light') : zh ? '切换至暗色' : 'Switch to dark'
  const expand = full ? (zh ? '退出沉浸' : 'Exit preview') : zh ? '沉浸预览' : 'Full preview'
  const overview = zh ? '工作台概览' : 'Overview'
  const gallery = zh ? '私人图库' : 'Private gallery'
  const title =
    current === 'overview'
      ? overview
      : current === 'gallery'
        ? zh
          ? '全部图片'
          : 'All images'
        : model.label(current)
  const path = current === 'overview' ? [] : [{ id: 'gallery', label: gallery }]
  if (current !== 'overview' && current !== 'gallery') path.push({ id: current, label: title })
  return (
    <ToastProvider
      label={zh ? '操作通知' : 'Notifications'}
      closeLabel={zh ? '关闭通知' : 'Dismiss notification'}
    >
      <article className={styles.sample} data-full={full}>
        <h1>Inspector</h1>
        <div className={styles.workspace} data-surface="canvas">
          <header className={styles.top} data-surface="shell">
            <div className={styles.logo} data-collapsed={collapsed}>
              <img src={symbol} alt="GoFurry" />
              <strong>Workspace</strong>
            </div>
            <Breadcrumb
              className={styles.crumbs}
              onNavigate={setCurrent}
              label={zh ? '当前位置' : 'Location'}
              items={[{ id: 'overview', label: overview }, ...path]}
            />
            <div className={styles.controls}>
              <SegmentedControl
                aria-label={zh ? '面板背景' : 'Inspector surface'}
                size="sm"
                value={surface}
                onValueChange={setSurface}
                options={[
                  { value: 'canvas', label: 'A · Canvas' },
                  { value: 'shell', label: 'B · Shell' },
                ]}
              />
              <Tooltip label={appearance}>
                <IconButton aria-label={appearance} onClick={() => onThemeChange(dark ? 'light' : 'dark')}>
                  {dark ? <SunIcon /> : <MoonIcon />}
                </IconButton>
              </Tooltip>
              <Tooltip label={expand}>
                <IconButton aria-label={expand} onClick={() => onFullChange(!full)}>
                  {full ? <ArrowsInSimpleIcon /> : <ArrowsOutSimpleIcon />}
                </IconButton>
              </Tooltip>
            </div>
          </header>
          <div className={styles.columns}>
            <SidebarNavigation
              className={styles.navigation}
              label={zh ? '工作台导航' : 'Workspace navigation'}
              collapsed={collapsed}
              onCollapsedChange={setSidebarCollapsed}
              toggleLabels={zh ? { expand: '展开侧栏', collapse: '收起侧栏' } : undefined}
            >
              <NavGroup>
                <NavItem
                  icon={SquaresFourIcon}
                  label={overview}
                  active={current === 'overview'}
                  onClick={() => setCurrent('overview')}
                />
                <NavItem
                  icon={ImagesSquareIcon}
                  label={gallery}
                  active={current === 'gallery'}
                  onClick={() => setCurrent('gallery')}
                  count={images.length}
                />
              </NavGroup>
              {!collapsed && (
                <>
                  <NavSeparator />
                  <NavGroup title={zh ? '文件夹' : 'Folders'}>
                    <Tree
                      className={styles.tree}
                      label={zh ? '文件夹' : 'Folders'}
                      items={model.items}
                      current={current}
                      onActivate={setCurrent}
                      expanded={expanded}
                      onExpandedChange={setExpanded}
                    />
                  </NavGroup>
                </>
              )}
            </SidebarNavigation>
            <WorkArea zh={zh} title={title} surface={surface} />
          </div>
        </div>
      </article>
    </ToastProvider>
  )
}
