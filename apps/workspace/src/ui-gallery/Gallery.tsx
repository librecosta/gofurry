import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { PaletteIcon } from '@phosphor-icons/react/dist/csr/Palette'
import { TextTIcon } from '@phosphor-icons/react/dist/csr/TextT'
import { RulerIcon } from '@phosphor-icons/react/dist/csr/Ruler'
import { ShapesIcon } from '@phosphor-icons/react/dist/csr/Shapes'
import { StackIcon } from '@phosphor-icons/react/dist/csr/Stack'
import { WaveformIcon } from '@phosphor-icons/react/dist/csr/Waveform'
import { PathIcon } from '@phosphor-icons/react/dist/csr/Path'
import { SidebarSimpleIcon } from '@phosphor-icons/react/dist/csr/SidebarSimple'
import { ListBulletsIcon } from '@phosphor-icons/react/dist/csr/ListBullets'
import { SlidersHorizontalIcon } from '@phosphor-icons/react/dist/csr/SlidersHorizontal'
import { DotsThreeOutlineIcon } from '@phosphor-icons/react/dist/csr/DotsThreeOutline'
import { SunIcon } from '@phosphor-icons/react/dist/csr/Sun'
import { MoonIcon } from '@phosphor-icons/react/dist/csr/Moon'
import { MonitorIcon } from '@phosphor-icons/react/dist/csr/Monitor'
import { TranslateIcon } from '@phosphor-icons/react/dist/csr/Translate'
import { Preferences } from '../app/shell/menus'
import { copy, usePreferences } from '../i18n/preferences'
import { ScrollArea } from '../ui/components/ScrollArea'
import symbol from '../assets/symbol.svg'
import { Controls, FolderSamples, UploadSamples } from './GalleryControls'
import { LegacyColors } from './Foundations'
import { Actions, Feedback, PreferenceSamples, Identity, Layout, Navigation, SampleShell } from './Samples'
import { Inspector } from './previews/Inspector'
import { Surfaces } from './previews/ColorSamples'
import { TypeSpecimen, Scale } from './previews/Specimens'
import { ActionSamples } from './actions/ActionSamples'
import { CursorClickIcon } from '@phosphor-icons/react/dist/csr/CursorClick'
import { TableIcon } from '@phosphor-icons/react/dist/csr/Table'
import { SquaresFourIcon } from '@phosphor-icons/react/dist/csr/SquaresFour'
import { RowsIcon } from '@phosphor-icons/react/dist/csr/Rows'
import { Behaviors } from './Behaviors'
import { MagnifyingGlassIcon } from '@phosphor-icons/react/dist/csr/MagnifyingGlass'
import { TextAlignLeftIcon } from '@phosphor-icons/react/dist/csr/TextAlignLeft'
import { CaretDownIcon } from '@phosphor-icons/react/dist/csr/CaretDown'
import { MultiSelectSamples } from './MultiSelectSamples'
import { ComboboxSamples } from './ComboboxSamples'
import { SelectSamples } from './SelectSamples'
import { SearchFieldSamples } from './SearchFieldSamples'
import { CheckSquareIcon } from '@phosphor-icons/react/dist/csr/CheckSquare'
import { RadioButtonIcon } from '@phosphor-icons/react/dist/csr/RadioButton'
import { ToggleRightIcon } from '@phosphor-icons/react/dist/csr/ToggleRight'
import { ColumnsIcon } from '@phosphor-icons/react/dist/csr/Columns'
import { FunnelIcon } from '@phosphor-icons/react/dist/csr/Funnel'
import { SliderSamples, FilterChipSamples } from './FilterSamples'
import { SwitchSamples, SegmentSamples } from './SelectionSamples'
import { CheckboxSamples, RadioSamples } from './ChoiceSamples'
import { TextareaSamples } from './TextareaSamples'
import { TextFieldSamples } from './TextFieldSamples'
import { CardSamples } from './CardSamples'
import { ChatTextIcon } from '@phosphor-icons/react/dist/csr/ChatText'
import { DrawerSamples } from './DrawerSamples'
import { DialogSamples, ConfirmDialogSamples } from './DialogSamples'
import { PopoverSamples } from './PopoverSamples'
import { FloatingSamples } from './FloatingSamples'
import { MenuSamples, ContextMenuSamples } from './MenuSamples'
import { BellIcon } from '@phosphor-icons/react/dist/csr/Bell'
import { InfoIcon } from '@phosphor-icons/react/dist/csr/Info'
import { TabsIcon } from '@phosphor-icons/react/dist/csr/Tabs'
import { TabsSamples, BreadcrumbSamples } from './NavigationSamples'
import { TreeStructureIcon } from '@phosphor-icons/react/dist/csr/TreeStructure'
import { TagIcon } from '@phosphor-icons/react/dist/csr/Tag'
import { UserCircleIcon } from '@phosphor-icons/react/dist/csr/UserCircle'
import { ChartBarHorizontalIcon } from '@phosphor-icons/react/dist/csr/ChartBarHorizontal'
import { TrayIcon } from '@phosphor-icons/react/dist/csr/Tray'
import { CircleNotchIcon } from '@phosphor-icons/react/dist/csr/CircleNotch'
import { PageHeaderSamples } from './PageHeaderSamples'
import { InspectorSample } from './InspectorSample'
import { TableSamples } from './TableSamples'
import { ListSamples } from './ListSamples'
import { StateSamples } from './StateSamples'
import { LoadingSamples } from './LoadingSamples'
import { ProgressSamples } from './ProgressSamples'
import { AvatarSamples } from './AvatarSamples'
import { DataDisplaySamples } from './DataDisplaySamples'
import { PaginationSamples } from './PaginationSamples'
import { TreePickerSamples } from './TreePickerSamples'
import { TreeSamples } from './TreeSamples'
import { SidebarSamples } from './SidebarSamples'
import { ToastSamples } from './ToastSamples'
import { InlineNoticeSamples } from './InlineNoticeSamples'
import { TooltipSamples } from './TooltipSamples'
import { SurfaceSamples } from './SurfaceSamples'
import { ScrollExamples } from './ScrollExamples'
import { NavigationDemo } from './NavigationDemo'
import '../styles/foundations/_index.scss'
import './previews/preview.scss'
import styles from './Gallery.module.scss'

const mainGroups = [
  {
    en: 'Foundations',
    zh: '设计基础',
    pages: [
      ['colors', 'Colors', '颜色', PaletteIcon],
      ['inspector', 'Color inspector', '颜色检查器', SlidersHorizontalIcon],
      ['typography', 'Typography', '文字排版', TextTIcon],
      ['metrics', 'Spacing & sizing', '间距与尺寸', RulerIcon],
      ['icons', 'Icons', '图标', ShapesIcon],
      ['elevation', 'Elevation', '层级与阴影', StackIcon],
      ['motion', 'Motion', '动效', WaveformIcon],
    ],
  },
  {
    en: 'Actions',
    zh: '操作',
    pages: [
      ['button', 'Button', '按钮', CursorClickIcon],
      ['icon-button', 'IconButton', '图标按钮', SquaresFourIcon],
      ['button-group', 'ButtonGroup', '连体按钮组', SquaresFourIcon],
      ['split-button', 'SplitButton', '分裂按钮', CursorClickIcon],
      ['action-row', 'ActionRow', '独立操作排列', RowsIcon],
    ],
  },
  {
    en: 'Forms & Selection',
    zh: '表单与选择',
    pages: [
      ['text-field', 'TextField', '单行输入', TextTIcon],
      ['search-field', 'SearchField', '搜索输入', MagnifyingGlassIcon],
      ['textarea', 'Textarea', '多行输入', TextAlignLeftIcon],
      ['select', 'Select', '下拉选择', CaretDownIcon],
      ['combobox', 'Combobox', '搜索选择', MagnifyingGlassIcon],
      ['multi-select', 'MultiSelect', '多选', ListBulletsIcon],
      ['checkbox', 'Checkbox', '复选框', CheckSquareIcon],
      ['radio', 'Radio', '单选框', RadioButtonIcon],
      ['switch', 'Switch', '开关', ToggleRightIcon],
      ['segmented-control', 'SegmentedControl', '分段选择', ColumnsIcon],
      ['slider', 'Slider', '滑动条', SlidersHorizontalIcon],
      ['filter-chip', 'FilterChip', '筛选条件', FunnelIcon],
    ],
  },
  {
    en: 'Surfaces & Workspace',
    zh: '表面与工作台',
    pages: [
      ['surface', 'Surface', '表面', StackIcon],
      ['card', 'Card', '轻卡片', SquaresFourIcon],
      ['scroll-area', 'ScrollArea', '滚动区域', ListBulletsIcon],
      ['page-header', 'PageHeader & Toolbar', '页面标题与工具栏', RowsIcon],
      ['inspector-panel', 'Inspector & Workspace', '属性面板与工作台', SidebarSimpleIcon],
    ],
  },
  {
    en: 'Overlays',
    zh: '浮层',
    pages: [
      ['floating-surface', 'Floating Surface', '浮层表面', StackIcon],
      ['tooltip', 'Tooltip', '工具提示', ChatTextIcon],
      ['menu', 'Menu', '菜单', ListBulletsIcon],
      ['context-menu', 'ContextMenu', '右键菜单', CursorClickIcon],
      ['popover', 'Popover', '交互浮层', StackIcon],
      ['dialog', 'Dialog', '对话框', StackIcon],
      ['confirm-dialog', 'ConfirmDialog', '确认对话框', CheckSquareIcon],
      ['drawer', 'Drawer', '抽屉', SidebarSimpleIcon],
    ],
  },
  {
    en: 'Navigation',
    zh: '导航',
    pages: [
      ['tabs', 'Tabs', '选项卡', TabsIcon],
      ['breadcrumb', 'Breadcrumb', '面包屑', PathIcon],
      ['sidebar-navigation', 'Sidebar Navigation', '侧边导航', SidebarSimpleIcon],
      ['tree', 'Tree', '树形目录', TreeStructureIcon],
      ['tree-picker', 'TreePicker', '树形选择器', TreeStructureIcon],
      ['pagination', 'Pagination', '分页', DotsThreeOutlineIcon],
      ['navigation-progress', 'NavigationProgress', '导航加载条', PathIcon],
    ],
  },
  {
    en: 'Data Display',
    zh: '数据展示',
    pages: [
      ['data-display', 'Badge, Status & Tag', '徽标、状态与标签', TagIcon],
      ['avatar', 'Avatar', '头像', UserCircleIcon],
      ['progress', 'Progress', '进度与容量', ChartBarHorizontalIcon],
      ['list', 'List', '列表', ListBulletsIcon],
      ['table', 'Table', '表格', TableIcon],
    ],
  },
  {
    en: 'Feedback',
    zh: '反馈',
    pages: [
      ['loading', 'Loading', '加载反馈', CircleNotchIcon],
      ['content-states', 'States', '内容状态', TrayIcon],
      ['toast', 'Toast', '操作通知', BellIcon],
      ['inline-notice', 'InlineNotice', '局部提示', InfoIcon],
    ],
  },
] as const
const migrationGroups = [
  {
    en: 'Existing · Pending migration',
    zh: '现有组件 · 待迁移',
    pages: [
      ['semantic', 'Semantic colors', '语义颜色'],
      ['actions', 'Actions', '操作按钮'],
      ['controls', 'Inputs & menus', '输入与菜单'],
      ['navigation', 'Navigation', '导航'],
      ['feedback', 'Feedback', '反馈提示'],
      ['identity', 'Identity', '账户入口'],
      ['preferences', 'Preferences', '偏好设置'],
      ['layout', 'Layout', '页面布局'],
      ['folders', 'Folders & drag', '文件夹与拖拽'],
      ['uploads', 'Upload review', '上传确认'],
    ],
  },
] as const

const query = new URLSearchParams(location.search)
const legacy = query.get('legacy') === '1'
const groups = legacy ? migrationGroups : mainGroups
const isFull = () =>
  !legacy &&
  location.hash === '#inspector-panel' &&
  new URLSearchParams(location.search).get('preview') === 'full'

export default function Gallery() {
  const preferences = usePreferences('lab')
  const { locale, changeLocale } = preferences
  const zh = locale === 'zh'
  const [hash, setHash] = useState(location.hash)
  const [full, setFull] = useState(isFull)
  function changeFull(next: boolean) {
    const url = new URL(location.href)
    if (next) url.searchParams.set('preview', 'full')
    else url.searchParams.delete('preview')
    history.replaceState(history.state, '', url)
    setFull(next)
  }
  const selected = useRef<HTMLAnchorElement>(null)
  const group = groups.find(g => g.pages.some(([id]) => '#' + id === hash)) ?? groups[0]
  const page = group.pages.find(([id]) => '#' + id === hash) ?? group.pages[0]
  const [key, en, cn] = page
  const title = zh ? cn : en
  const workbench = key === 'inspector-panel'
  const [temporaryTheme, setTemporaryTheme] = useState<typeof preferences.theme>()
  const theme = workbench ? (temporaryTheme ?? preferences.theme) : preferences.theme
  const changeTheme = workbench ? setTemporaryTheme : preferences.changeTheme
  useLayoutEffect(() => {
    if (!workbench) return
    document.documentElement.dataset.theme = theme
    return () => {
      document.documentElement.dataset.theme = preferences.theme
    }
  }, [workbench, theme, preferences.theme])
  const actions = group.en === 'Actions'
  const componentPage = group.en !== 'Foundations' && key !== 'scroll-area' && key !== 'navigation-progress'
  useLayoutEffect(() => {
    const url = new URL(location.href)
    const initial = url.searchParams.get('appearance')
    if (initial === 'light' || initial === 'dark') {
      changeTheme(initial)
      url.searchParams.delete('appearance')
      history.replaceState(history.state, '', url)
    }
  }, [])
  useEffect(() => {
    const change = () => {
      setTemporaryTheme(undefined)
      setHash(location.hash)
      setFull(isFull())
    }
    const exit = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || e.defaultPrevented) return
      if (
        location.hash === '#inspector-panel' &&
        e.target instanceof Element &&
        e.target.closest('[role=dialog], [role=alertdialog], [role=menu]')
      )
        return
      if (isFull()) changeFull(false)
    }
    window.addEventListener('hashchange', change)
    window.addEventListener('keydown', exit)
    return () => {
      window.removeEventListener('hashchange', change)
      window.removeEventListener('keydown', exit)
    }
  }, [])
  useEffect(() => {
    document.title = title + ' · Workspace UI Gallery'
    selected.current?.scrollIntoView({ block: 'nearest', inline: 'nearest' })
  }, [title, full])
  const sample = query.get('sample')
  if (legacy && (sample === 'gallery' || sample === 'overview'))
    return <SampleShell gallery={sample === 'gallery'} preferences={preferences} />
  const nav = (
    <nav className={styles.index} aria-label="UI Gallery">
      {groups.map(g => (
        <div key={g.en}>
          <h2>{g[locale]}</h2>
          {g.pages.map(([id, label, local, Icon]) => (
            <a
              href={'#' + id}
              key={id}
              ref={key === id ? selected : undefined}
              aria-current={key === id ? 'page' : undefined}
            >
              {Icon && <Icon />}
              {zh ? local : label}
            </a>
          ))}
        </div>
      ))}
    </nav>
  )

  const preview = actions ? (
    <ActionSamples zh={zh} page={key} />
  ) : key === 'menu' ? (
    <MenuSamples zh={zh} />
  ) : key === 'context-menu' ? (
    <ContextMenuSamples zh={zh} />
  ) : key === 'search-field' ? (
    <SearchFieldSamples zh={zh} />
  ) : key === 'textarea' ? (
    <TextareaSamples zh={zh} />
  ) : key === 'select' ? (
    <SelectSamples zh={zh} />
  ) : key === 'multi-select' ? (
    <MultiSelectSamples zh={zh} />
  ) : key === 'combobox' ? (
    <ComboboxSamples zh={zh} />
  ) : key === 'checkbox' ? (
    <CheckboxSamples zh={zh} />
  ) : key === 'radio' ? (
    <RadioSamples zh={zh} />
  ) : key === 'switch' ? (
    <SwitchSamples zh={zh} />
  ) : key === 'segmented-control' ? (
    <SegmentSamples zh={zh} />
  ) : key === 'slider' ? (
    <SliderSamples zh={zh} />
  ) : key === 'filter-chip' ? (
    <FilterChipSamples zh={zh} />
  ) : key === 'text-field' ? (
    <TextFieldSamples zh={zh} />
  ) : key === 'surface' ? (
    <SurfaceSamples zh={zh} />
  ) : key === 'floating-surface' ? (
    <FloatingSamples zh={zh} />
  ) : key === 'page-header' ? (
    <PageHeaderSamples zh={zh} />
  ) : workbench ? (
    <InspectorSample
      zh={zh}
      full={full}
      onFullChange={changeFull}
      theme={theme}
      onThemeChange={changeTheme}
    />
  ) : key === 'drawer' ? (
    <DrawerSamples zh={zh} />
  ) : key === 'dialog' ? (
    <DialogSamples zh={zh} />
  ) : key === 'confirm-dialog' ? (
    <ConfirmDialogSamples zh={zh} />
  ) : key === 'popover' ? (
    <PopoverSamples zh={zh} />
  ) : key === 'tabs' ? (
    <TabsSamples zh={zh} />
  ) : key === 'breadcrumb' ? (
    <BreadcrumbSamples zh={zh} />
  ) : key === 'sidebar-navigation' ? (
    <SidebarSamples zh={zh} />
  ) : key === 'content-states' ? (
    <StateSamples zh={zh} />
  ) : key === 'loading' ? (
    <LoadingSamples zh={zh} />
  ) : key === 'table' ? (
    <TableSamples zh={zh} />
  ) : key === 'list' ? (
    <ListSamples zh={zh} />
  ) : key === 'progress' ? (
    <ProgressSamples locale={locale} />
  ) : key === 'avatar' ? (
    <AvatarSamples locale={locale} />
  ) : key === 'data-display' ? (
    <DataDisplaySamples locale={locale} />
  ) : key === 'pagination' ? (
    <PaginationSamples locale={locale} />
  ) : key === 'tree-picker' ? (
    <TreePickerSamples zh={zh} />
  ) : key === 'tree' ? (
    <TreeSamples zh={zh} />
  ) : key === 'toast' ? (
    <ToastSamples zh={zh} />
  ) : key === 'inline-notice' ? (
    <InlineNoticeSamples zh={zh} />
  ) : key === 'tooltip' ? (
    <TooltipSamples zh={zh} />
  ) : key === 'card' ? (
    <CardSamples zh={zh} />
  ) : key === 'colors' ? (
    <Surfaces zh={zh} />
  ) : key === 'inspector' ? (
    <Inspector zh={zh} />
  ) : key === 'typography' ? (
    <TypeSpecimen zh={zh} />
  ) : key === 'metrics' || key === 'icons' ? (
    <Scale zh={zh} iconsOnly={key === 'icons'} />
  ) : key === 'motion' || key === 'elevation' ? (
    <Behaviors zh={zh} motion={key === 'motion'} />
  ) : key === 'scroll-area' ? (
    <ScrollExamples zh={zh} />
  ) : key === 'navigation-progress' ? (
    <NavigationDemo zh={zh} />
  ) : null
  return (
    <div className={styles.gallery} data-full={full}>
      <header className={styles.top} data-workspace-design="">
        <a href={legacy ? '#semantic' : '#colors'} className={styles.brand}>
          <img src={symbol} alt="" />
          <strong>Workspace</strong> UI Gallery
        </a>
        <div className={styles.trail}>
          <span>{group[locale]}</span> / <strong>{title}</strong>
        </div>
        <div className={styles.tools}>
          <div className={styles.themes}>
            {(['light', 'dark', 'system'] as const).map((t, i) => {
              const Icon = [SunIcon, MoonIcon, MonitorIcon][i]
              return (
                <button
                  key={t}
                  aria-label={copy[locale][t]}
                  title={copy[locale][t]}
                  aria-pressed={theme === t}
                  onClick={() => changeTheme(t)}
                >
                  <Icon />
                </button>
              )
            })}
          </div>
          <button
            aria-label={zh ? 'English' : '简体中文'}
            title={zh ? 'English' : '简体中文'}
            onClick={() => changeLocale(zh ? 'en' : 'zh')}
          >
            <TranslateIcon />
            <span>{zh ? 'English' : '简体中文'}</span>
          </button>
          {legacy && <Preferences {...preferences} />}
        </div>
      </header>
      <aside data-workspace-design="" className={styles.sidebar}>
        <ScrollArea axis="both" label={zh ? '设计目录' : 'Design index'} className={styles.directory}>
          {nav}
        </ScrollArea>
      </aside>
      {legacy ? (
        <div className={styles.legacy} key={key}>
          <main className={styles.content}>
            <h1>{title}</h1>
            <p>
              {zh
                ? '现有业务组件，尚未迁移到 Neutral Graphite 与 Compact。'
                : 'Existing product sample. Migration to Neutral Graphite and Compact is pending.'}
            </p>
            {key === 'actions' ? (
              <Actions locale={locale} />
            ) : key === 'navigation' ? (
              <Navigation preferences={preferences} />
            ) : key === 'identity' ? (
              <Identity preferences={preferences} />
            ) : key === 'preferences' ? (
              <PreferenceSamples preferences={preferences} />
            ) : key === 'feedback' ? (
              <Feedback locale={locale} />
            ) : key === 'controls' ? (
              <Controls locale={locale} />
            ) : key === 'folders' ? (
              <FolderSamples locale={locale} />
            ) : key === 'uploads' ? (
              <UploadSamples locale={locale} />
            ) : key === 'layout' ? (
              <Layout preferences={preferences} />
            ) : (
              <LegacyColors zh={zh} />
            )}
          </main>
        </div>
      ) : (
        <div
          className={styles.stage}
          data-workspace-design=""
          data-gallery-preview={componentPage ? undefined : ''}
          key={key}
        >
          {workbench ? (
            preview
          ) : (
            <ScrollArea label={title} className={styles.body}>
              {preview}
            </ScrollArea>
          )}
        </div>
      )}
    </div>
  )
}
