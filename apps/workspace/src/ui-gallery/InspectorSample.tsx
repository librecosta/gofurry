import { useId, useLayoutEffect, useMemo, useRef, useState, type ReactNode, type RefObject } from 'react'
import { ArrowsOutSimpleIcon } from '@phosphor-icons/react/dist/csr/ArrowsOutSimple'
import { ArrowsInSimpleIcon } from '@phosphor-icons/react/dist/csr/ArrowsInSimple'
import { InfoIcon } from '@phosphor-icons/react/dist/csr/Info'
import { ImagesSquareIcon } from '@phosphor-icons/react/dist/csr/ImagesSquare'
import { SquaresFourIcon } from '@phosphor-icons/react/dist/csr/SquaresFour'
import { SidebarSimpleIcon } from '@phosphor-icons/react/dist/csr/SidebarSimple'
import { SlidersHorizontalIcon } from '@phosphor-icons/react/dist/csr/SlidersHorizontal'
import { ArrowCounterClockwiseIcon } from '@phosphor-icons/react/dist/csr/ArrowCounterClockwise'
import { SunIcon } from '@phosphor-icons/react/dist/csr/Sun'
import { MoonIcon } from '@phosphor-icons/react/dist/csr/Moon'
import symbol from '../assets/symbol.svg'
import type { Theme } from '../i18n/preferences'
import { Button, IconButton } from '../ui/actions/Actions'
import { SegmentedControl } from '../ui/choices/SegmentedControl'
import { Inspector, inspectorWidths } from '../ui/components/Inspector'
import { ToastProvider } from '../ui/feedback/Toast'
import { Dialog } from '../ui/floating/Dialog'
import { Drawer } from '../ui/floating/Drawer'
import {
  Menu,
  MenuItem,
  MenuRadioGroup,
  MenuRadioItem,
  MenuSeparator,
  MenuCheckboxItem,
} from '../ui/floating/Menu'
import { Tooltip } from '../ui/floating/Tooltip'
import { Breadcrumb } from '../ui/navigation/Breadcrumb'
import { NavGroup, NavItem, NavSeparator, SidebarNavigation } from '../ui/navigation/SidebarNavigation'
import { Tree } from '../ui/navigation/Tree'
import { useFileSelection } from './FileSelectionSample'
import { InspectorDetails, scenarios, useDetailRead, type Scenario } from './InspectorDetails'
import { InspectorResources } from './InspectorResources'
import { images, resources, additionalPhotos, type Photo } from './previews/inspectorResources'
import { useResourceQuery } from './previews/useResourceQuery'
import { directories, directoryModel, initialBranches } from './treeDirectories'
import styles from './InspectorSample.module.scss'

type SampleProps = {
  zh: boolean
  full: boolean
  onFullChange: (full: boolean) => void
  theme: Theme
  onThemeChange: (theme: Theme) => void
}
type Sheet = { side: 'left' | 'right'; open: boolean; origin?: HTMLButtonElement }
const minimumCanvas = 560
const scrolling = [
  { value: 'pinned', label: 'A · Fully Pinned' },
  { value: 'compact', label: 'B · Compact on Scroll' },
] as const
const shortScrolling = [
  { value: 'pinned', label: 'A · Pinned', title: 'Fully Pinned' },
  { value: 'compact', label: 'B · Compact', title: 'Compact on Scroll' },
] as const

// Only this subtree updates during a drag. Keep the preference even while undocked.
function Dock({
  zh,
  contextKey,
  ...props
}: {
  zh: boolean
  contextKey: string
  id: string
  open: boolean
  maxWidth: number
  title: string
  onOpenChange: (next: boolean) => void
  triggerRef: RefObject<HTMLButtonElement | null>
  children: ReactNode
  footer: ReactNode
}) {
  const [width, setWidth] = useState<number>(inspectorWidths.initial)
  const body = useRef<HTMLDivElement>(null)
  useLayoutEffect(() => {
    if (body.current) body.current.scrollTop = 0
  }, [contextKey])
  const reset = zh ? '恢复默认宽度' : 'Reset width'
  return (
    <Inspector
      {...props}
      locale={zh ? 'zh' : 'en'}
      bodyRef={body}
      width={width}
      onWidthChange={setWidth}
      info={Math.min(width, props.maxWidth) + ' px'}
      actions={
        width !== inspectorWidths.initial && (
          <Tooltip label={reset}>
            <IconButton size="sm" aria-label={reset} onClick={() => setWidth(inspectorWidths.initial)}>
              <ArrowCounterClockwiseIcon />
            </IconButton>
          </Tooltip>
        )
      }
    />
  )
}

function Workbench({
  zh,
  full,
  onFullChange,
  theme,
  onThemeChange,
  reset,
}: SampleProps & { reset: () => void }) {
  const [sidebarCollapsed, setSidebarCollapsed] = useState<boolean>()
  const [current, setCurrent] = useState('gallery')
  const [expanded, setExpanded] = useState(new Set(initialBranches))
  const model = useMemo(() => directoryModel(directories, zh), [zh])
  const collapsed = sidebarCollapsed ?? !full
  const workspace = useRef<HTMLDivElement>(null)
  const work = useRef<HTMLDivElement>(null)
  const [available, setAvailable] = useState(0)
  const [mobile, setMobile] = useState(false)
  const [preferredOpen, setPreferredOpen] = useState(true)
  const [sheet, setSheet] = useState<Sheet>()
  const [preview, setPreview] = useState<{ photo: Photo; open: boolean }>()
  const origin = useRef<HTMLButtonElement>(null)
  function show(photo: Photo, button: HTMLButtonElement) {
    origin.current = button
    setPreview({ photo, open: true })
  }
  const navTrigger = useRef<HTMLButtonElement>(null)
  const trigger = useRef<HTMLButtonElement>(null)
  const panel = useId()
  const [scenario, setScenario] = useState<Scenario>('ready')
  const [showFooter, setShowFooter] = useState(false)
  const folderId = useRef(0)
  const [appended, setAppended] = useState(false)
  const [collection, setCollection] = useState(resources)
  const [scrollMode, setScrollMode] = useState<'pinned' | 'compact'>('pinned')
  const [shortLabels, setShortLabels] = useState(false)
  const [active, setActive] = useState<string | undefined>(images[0].id)
  const query = useResourceQuery(collection, zh)
  const { rows } = query
  const selection = useFileSelection(rows)
  const items = selection.selecting ? selection.selected : rows.filter(item => item.id === active)
  const item = items.length === 1 ? items[0] : undefined
  const contextKey = item?.id ?? (items.length ? 'summary' : 'empty')
  const heading =
    item?.kind === 'image'
      ? zh
        ? '图片信息'
        : 'Image information'
      : item?.kind === 'folder'
        ? zh
          ? '文件夹信息'
          : 'Folder information'
        : items.length
          ? zh
            ? '已选择 ' + items.length + ' 项'
            : items.length + ' selected'
          : zh
            ? '详细信息'
            : 'Details'
  const maxWidth = Math.max(0, Math.min(inspectorWidths.max, available - minimumCanvas))
  const canDock = maxWidth >= inspectorWidths.min
  const navigation = sheet?.side === 'left'
  const docked = canDock && preferredOpen && !sheet
  const read = useDetailRead(
    item?.kind === 'image' ? item.id : undefined,
    scenario,
    docked || sheet?.side === 'right',
  )
  function closeSheet() {
    setPreview(undefined)
    setSheet(prev => prev && { ...prev, open: false })
  }

  useLayoutEffect(() => {
    const container = work.current!
    const observer = new ResizeObserver(entries => {
      for (const entry of entries) {
        if (entry.target === container) setAvailable(Math.floor(entry.contentRect.width))
        else {
          setMobile(entry.contentRect.width < 840)
          setShortLabels(entry.contentRect.width < 560)
        }
      }
    })
    observer.observe(workspace.current!)
    observer.observe(container)
    return () => observer.disconnect()
  }, [])
  // Wait for the existing modal to finish restoring focus and scroll before docking.
  useLayoutEffect(() => {
    if (sheet?.open && (navigation ? !mobile : canDock)) closeSheet()
  }, [sheet, navigation, canDock, mobile])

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
  const settings = zh ? '预览设置' : 'Preview settings'
  const nav = zh ? '工作台导航' : 'Workspace navigation'
  const toggle = docked
    ? zh
      ? '关闭属性面板'
      : 'Close inspector'
    : canDock
      ? zh
        ? '打开属性面板'
        : 'Open inspector'
      : zh
        ? '查看属性'
        : 'View details'
  const notifications = {
    label: zh ? '操作通知' : 'Notifications',
    closeLabel: zh ? '关闭通知' : 'Dismiss notification',
  }
  const details = <InspectorDetails items={items} zh={zh} read={read} show={show} />
  const dialog = preview && (
    <Dialog
      title={preview.photo.name}
      closeLabel={zh ? '关闭大图' : 'Close image'}
      size="xl"
      open={preview.open}
      onOpenChange={open => setPreview({ ...preview, open })}
      finalFocus={() => (origin.current?.isConnected ? origin.current : trigger.current)}
    >
      <img className={styles.large} src={preview.photo.src} alt={preview.photo.name} />
    </Dialog>
  )
  const footer = showFooter && <Button onClick={() => setShowFooter(false)}>{zh ? '完成' : 'Done'}</Button>

  function directory(compact: boolean) {
    function navigate(id: string) {
      setCurrent(id)
      if (navigation) closeSheet()
    }
    return (
      <>
        <NavGroup>
          <NavItem
            icon={SquaresFourIcon}
            label={overview}
            active={current === 'overview'}
            onClick={() => navigate('overview')}
          />
          <NavItem
            icon={ImagesSquareIcon}
            label={gallery}
            active={current === 'gallery'}
            onClick={() => navigate('gallery')}
            count={collection.filter(item => item.kind === 'image').length}
          />
        </NavGroup>
        {!compact && (
          <>
            <NavSeparator />
            <NavGroup title={zh ? '文件夹' : 'Folders'}>
              <Tree
                className={styles.tree}
                label={zh ? '文件夹' : 'Folders'}
                items={model.items}
                current={current}
                onActivate={navigate}
                expanded={expanded}
                onExpandedChange={setExpanded}
              />
            </NavGroup>
          </>
        )}
      </>
    )
  }
  return (
    <ToastProvider {...notifications}>
      <article
        className={styles.sample}
        data-full={full}
        onKeyDown={e => {
          if (
            e.key !== 'Escape' ||
            e.defaultPrevented ||
            sheet ||
            preview?.open ||
            !e.currentTarget.contains(e.target as Node)
          )
            return
          if ((e.target as HTMLElement).closest('aside [role=region]'))
            trigger.current?.focus({ preventScroll: true })
          if (selection.selecting) {
            e.preventDefault()
            selection.exit()
          } else if (active) {
            e.preventDefault()
            setActive(undefined)
          }
        }}
      >
        <h1>Inspector</h1>
        <div ref={workspace} className={styles.workspace} data-surface="canvas">
          <header className={styles.top} data-surface="shell">
            <IconButton
              className={styles.navToggle}
              ref={navTrigger}
              aria-label={zh ? '打开导航' : 'Open navigation'}
              aria-haspopup="dialog"
              onClick={() => setSheet({ side: 'left', open: true })}
            >
              <SidebarSimpleIcon />
            </IconButton>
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
                size="sm"
                aria-label={zh ? '顶部吸附' : 'Header pinning'}
                value={scrollMode}
                options={shortLabels ? shortScrolling : scrolling}
                onValueChange={setScrollMode}
              />
              <Menu
                label={settings}
                align="end"
                trigger={
                  <IconButton aria-label={settings}>
                    <SlidersHorizontalIcon />
                  </IconButton>
                }
              >
                <MenuRadioGroup value={scenario} onValueChange={value => setScenario(value as Scenario)}>
                  {scenarios.map(([value, cn, en]) => (
                    <MenuRadioItem key={value} value={value} label={zh ? cn : en} />
                  ))}
                </MenuRadioGroup>
                <MenuSeparator />
                <MenuCheckboxItem
                  label={zh ? '显示底部操作' : 'Show footer'}
                  checked={showFooter}
                  onCheckedChange={setShowFooter}
                />
                {!appended && (
                  <MenuItem
                    label={zh ? '追加 15 张图片' : 'Append 15 images'}
                    onClick={() => {
                      setCollection(items => [...items, ...additionalPhotos])
                      setAppended(true)
                    }}
                  />
                )}
                <MenuItem label={zh ? '重置预览' : 'Reset preview'} onClick={reset} />
              </Menu>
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
              label={nav}
              collapsed={collapsed}
              onCollapsedChange={setSidebarCollapsed}
              toggleLabels={zh ? { expand: '展开侧栏', collapse: '收起侧栏' } : undefined}
            >
              {directory(collapsed)}
            </SidebarNavigation>
            <div ref={work} className={styles.work}>
              <InspectorResources
                scrollMode={scrollMode}
                directory={current}
                onDetails={({ item, button }) => {
                  setActive(item.id)
                  if (canDock) setPreferredOpen(true)
                  else setSheet({ side: 'right', open: true, origin: button })
                }}
                onRemove={id => {
                  setCollection(items => items.filter(item => item.id !== id))
                  if (active === id) setActive(undefined)
                  selection.forget(id)
                }}
                show={show}
                zh={zh}
                title={title}
                query={query}
                createFolder={name => {
                  const now = new Date()
                  const created = now.toISOString().slice(0, 16).replace('T', ' ')
                  const id = 'local-' + ++folderId.current
                  setCollection(items => [
                    {
                      id,
                      name,
                      kind: 'folder',
                      location: zh ? '根目录' : 'Root',
                      created,
                      updated: created,
                      childCount: 0,
                      imageCount: 0,
                    },
                    ...items,
                  ])
                }}
                active={active}
                onActive={setActive}
                selection={selection}
                docked={docked}
                toggle={
                  <Tooltip label={toggle}>
                    <IconButton
                      ref={trigger}
                      aria-label={toggle}
                      aria-expanded={docked || (sheet?.side === 'right' && sheet.open)}
                      aria-haspopup={canDock ? undefined : 'dialog'}
                      aria-controls={docked ? panel : undefined}
                      className={styles.toggle}
                      onClick={() =>
                        canDock ? setPreferredOpen(!preferredOpen) : setSheet({ side: 'right', open: true })
                      }
                    >
                      {canDock ? <SidebarSimpleIcon weight={docked ? 'duotone' : 'regular'} /> : <InfoIcon />}
                    </IconButton>
                  </Tooltip>
                }
              />
              <Dock
                contextKey={contextKey}
                zh={zh}
                open={docked}
                onOpenChange={setPreferredOpen}
                triggerRef={trigger}
                id={panel}
                maxWidth={maxWidth}
                title={heading}
                footer={footer}
              >
                {docked && details}
              </Dock>
            </div>
          </div>
        </div>
        {!sheet && dialog}
        <Drawer
          side={navigation ? 'left' : 'right'}
          size={navigation ? 'sm' : 'md'}
          open={!!sheet?.open}
          title={navigation ? nav : heading}
          closeLabel={zh ? '关闭' : 'Close'}
          finalFocus={() => {
            if (navigation && mobile) return navTrigger.current
            if (sheet?.origin?.getClientRects().length) return sheet.origin
            return trigger.current
          }}
          onOpenChange={next => {
            if (!next) closeSheet()
          }}
          onOpenChangeComplete={next => {
            if (!next) setSheet(undefined)
          }}
          footer={!navigation && footer}
        >
          {sheet &&
            (navigation ? (
              <SidebarNavigation className={styles.mobile} label={nav}>
                {directory(false)}
              </SidebarNavigation>
            ) : (
              <ToastProvider {...notifications}>
                <div className={styles.drawerDetails}>{details}</div>
                {dialog}
              </ToastProvider>
            ))}
        </Drawer>
      </article>
    </ToastProvider>
  )
}

export function InspectorSample(props: SampleProps) {
  const [version, setVersion] = useState(0)
  return <Workbench {...props} key={version} reset={() => setVersion(v => v + 1)} />
}
