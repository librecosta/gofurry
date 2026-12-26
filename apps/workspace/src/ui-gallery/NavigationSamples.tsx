import { useEffect, useState } from 'react'
import { ImagesSquareIcon } from '@phosphor-icons/react/dist/csr/ImagesSquare'
import { ClockIcon } from '@phosphor-icons/react/dist/csr/Clock'
import { FolderSimpleIcon } from '@phosphor-icons/react/dist/csr/FolderSimple'
import { ArchiveIcon } from '@phosphor-icons/react/dist/csr/Archive'
import { Button } from '../ui/actions/Actions'
import { SegmentedControl } from '../ui/choices/SegmentedControl'
import { Slider } from '../ui/choices/Slider'
import { Tabs, NavTabs, type TabItem } from '../ui/navigation/Tabs'
import { Breadcrumb } from '../ui/navigation/Breadcrumb'
import { photos } from './previews/photos'
import layout from './Containers.module.scss'
import styles from './NavigationSamples.module.scss'

type Sample = { zh: boolean }

// Keep the Gallery hash intact, including on reload and native new-tab navigation.
function useDestination(parameter: string) {
  function read() {
    return new URLSearchParams(location.search).get(parameter) ?? undefined
  }
  const [current, set] = useState(read)
  useEffect(() => {
    const sync = () => set(read())
    window.addEventListener('popstate', sync)
    return () => window.removeEventListener('popstate', sync)
  }, [parameter])
  function href(id: string) {
    const url = new URL(location.href)
    url.searchParams.set(parameter, id)
    return url.href
  }
  function navigate(id: string, url: string) {
    if (location.href !== url) history.pushState(history.state, '', url)
    set(id)
  }
  return { current, href, navigate }
}

function Width({
  zh,
  min,
  max,
  value,
  change,
}: Sample & { min: number; max: number; value: number; change: (value: number) => void }) {
  return (
    <Slider
      size="sm"
      layout="inline"
      label={zh ? '容器宽度' : 'Container width'}
      min={min}
      max={max}
      step={4}
      value={value}
      onValueChange={change}
      formatValue={v => v + ' px'}
      className={styles.width}
    />
  )
}

function directions(zh: boolean) {
  return zh ? { previous: '向左滚动', next: '向右滚动' } : undefined
}

function Underlines({ zh }: Sample) {
  const [sample, setSample] = useState<'image' | 'icons' | 'short' | 'long'>('image')
  const [value, set] = useState<string | null>('info')
  const [counts, update] = useState(false)
  const photo = photos[0]
  const info = zh ? '冬日山巅 · 480 × 270 px · WebP' : 'Winter summit · 480 × 270 px · WebP'
  const source = zh ? '本地导入 · 插画收藏' : 'Local import · Illustration collection'
  const tags = zh ? '狐狸、山景、日落' : 'Fox, mountains, sunset'
  const fit = zh ? '适应窗口 · 保留原始比例' : 'Fit to window · Original aspect ratio'
  const sets: Record<string, TabItem[]> = {
    image: [
      { value: 'info', label: zh ? '基本信息' : 'Basic information', panel: info },
      { value: 'source', label: zh ? '来源信息' : 'Source', panel: source },
      { value: 'tags', label: zh ? '标签管理' : 'Manage tags', panel: tags },
      { value: 'display', label: zh ? '显示设置' : 'Display settings', panel: fit },
    ],
    short: [
      { value: 'info', label: zh ? '概览' : 'Overview', panel: info },
      { value: 'source', label: zh ? '详情' : 'Details', panel: source },
      { value: 'tags', label: zh ? '标签' : 'Tags', panel: tags },
    ],
    icons: [
      {
        value: 'info',
        label: zh ? '全部图片' : 'All images',
        count: counts ? 1024 : 128,
        icon: <ImagesSquareIcon />,
        panel: zh ? '当前图库中的所有图片' : 'All files in this gallery',
      },
      {
        value: 'recent',
        label: zh ? '最近添加' : 'Recently added',
        count: counts ? 120 : 24,
        icon: <ClockIcon />,
        panel: zh ? '最近七天导入' : 'Imported in the last seven days',
      },
      {
        value: 'unfiled',
        label: zh ? '未分类' : 'Unfiled',
        count: counts ? 0 : 8,
        icon: <FolderSimpleIcon />,
        panel: zh ? '尚未归入文件夹' : 'Images without a folder',
      },
      {
        value: 'archive',
        label: zh ? '归档' : 'Archive',
        count: 0,
        icon: <ArchiveIcon />,
        disabled: true,
        panel: null,
      },
    ],
    long: [
      { value: 'info', label: '图片详情与拍摄信息', panel: info },
      { value: 'source', label: 'Source and attribution', panel: source },
      { value: 'tags', label: 'タグとコレクション', panel: tags },
      { value: 'display', label: '显示设置 · Layout', panel: fit },
    ],
  }
  const items = sets[sample].map(item => ({
    ...item,
    panel: (
      <div className={styles.preview}>
        <img alt="" src={photo.src} />
        {item.panel}
      </div>
    ),
  }))
  return (
    <>
      <div className={layout.inline}>
        <h1>Tabs</h1>
        <SegmentedControl
          size="sm"
          label={zh ? '示例内容' : 'Example content'}
          value={sample}
          onValueChange={next => {
            if (next) {
              setSample(next)
              set('info')
            }
          }}
          options={[
            { value: 'image', label: zh ? '图片信息' : 'Image' },
            { value: 'short', label: zh ? '短文字' : 'Short' },
            { value: 'icons', label: zh ? '图标与数量' : 'Icons & counts' },
            { value: 'long', label: zh ? '多语言' : 'Languages' },
          ]}
        />
      </div>
      {['A · Content Width', 'B · Full Width'].map((name, i) => (
        <section key={name} className={i === 1 ? styles.full : undefined}>
          <h2>{name}</h2>
          <Tabs items={items} value={value} label={name} onValueChange={set} scrollLabels={directions(zh)} />
        </section>
      ))}
      {sample === 'icons' && (
        <Button size="sm" className={styles.refresh} onClick={() => update(v => !v)}>
          {zh ? '更新数量' : 'Update counts'}
        </Button>
      )}
    </>
  )
}

export function TabsSamples({ zh }: Sample) {
  const page = useDestination('section')
  const [width, change] = useState(400)
  const sections = [
    { id: 'library', label: zh ? '私人图库' : 'Library' },
    { id: 'wallpaper', label: zh ? '壁纸池' : 'Wallpapers' },
    { id: 'settings', label: zh ? '偏好设置' : 'Preferences' },
  ]
  const current = sections.find(item => item.id === page.current) ?? sections[0]
  const groups = [
    ['details', '基本信息', 'Information', '名称与描述', 'Name and description'],
    ['source', '来源信息', 'Source', '原始链接与作者', 'Source links and credits'],
    ['tags', '标签管理', 'Tags', '名称与别名', 'Names and aliases'],
    ['layout', '显示与布局', 'Display & layout', '缩略图尺寸与排列', 'Thumbnail size and order'],
    ['images', '图片偏好', 'Image preferences', '图片适配方式', 'Image fit'],
    ['uploads', '上传设置', 'Upload settings', '同名文件处理', 'Duplicate file names'],
    ['space', '存储空间', 'Storage', '容量与用量', 'Capacity and usage'],
    ['keys', '快捷操作', 'Shortcuts', '键盘快捷键', 'Keyboard shortcuts'],
  ]
  return (
    <article className={layout.page + ' ' + styles.page}>
      <Underlines zh={zh} />
      <div className={styles.pair}>
        <section>
          <h2>Soft</h2>
          <Tabs
            variant="soft"
            label={zh ? '收藏范围' : 'Collections'}
            scrollLabels={directions(zh)}
            items={[
              {
                value: 'all',
                label: zh ? '全部' : 'All',
                panel: zh ? '冬季收藏 · 插画与摄影' : 'Winter collection · Illustrations and photographs',
              },
              {
                value: 'recent',
                label: zh ? '最近使用' : 'Recent',
                panel: zh ? '最近打开的收藏' : 'Recently opened collections',
              },
              {
                value: 'shared',
                label: zh ? '共享' : 'Shared',
                panel: zh ? '协作中的收藏' : 'Collaborative collections',
              },
            ]}
          />
        </section>
        <section>
          <h2>NavTabs</h2>
          <NavTabs
            label={zh ? '工作区分区' : 'Workspace sections'}
            items={sections.map(s => ({ ...s, href: page.href(s.id) }))}
            current={current.id}
            onNavigate={page.navigate}
            scrollLabels={directions(zh)}
          />
          <p className={styles.location}>
            {zh ? '当前页面' : 'Current page'} · {current.label}
          </p>
        </section>
      </div>
      <section>
        <div className={layout.inline}>
          <h2>{zh ? '横向滚动 · 手动激活' : 'Horizontal scroll · Manual activation'}</h2>
          <Width zh={zh} min={192} max={960} value={width} change={change} />
        </div>
        <div className={styles.resizable} style={{ width }}>
          <Tabs
            label={zh ? '设置分区' : 'Settings sections'}
            activateOnFocus={false}
            scrollLabels={directions(zh)}
            items={groups.map(([value, cn, en, detail, summary]) => ({
              value,
              label: zh ? cn : en,
              panel: zh ? detail : summary,
            }))}
          />
        </div>
        <p className={styles.hint}>
          {zh
            ? '使用左右方向键移动焦点，按 Enter 或空格切换内容。'
            : 'Move focus with the arrow keys. Press Enter or Space to switch sections.'}
        </p>
      </section>
    </article>
  )
}

export function BreadcrumbSamples({ zh }: Sample) {
  const folder = useDestination('folder')
  const [width, change] = useState(256)
  const root = zh ? '图库' : 'Gallery'
  const deep = [
    ['gallery', root],
    ['illustration', zh ? '插画' : 'Illustrations'],
    ['wolf', zh ? '狼' : 'Wolves'],
    ['winter', zh ? '冬季' : 'Winter'],
    ['year', '2026'],
    ['europe', zh ? '欧洲' : 'Europe'],
    ['snow', zh ? '雪景' : 'Snow'],
  ]
  function path(id: string, nodes: string[][], label: string, icon = false) {
    const items = nodes.map(([key, text], i) => {
      const value = id + '-' + key
      return {
        id: value,
        label: text,
        href: folder.href(value),
        icon: icon && !i ? <ImagesSquareIcon /> : undefined,
      }
    })
    return (
      <Breadcrumb
        label={label}
        items={items}
        current={folder.current}
        overflowLabel={zh ? '显示上级路径' : 'Show ancestors'}
        onNavigate={folder.navigate}
      />
    )
  }
  return (
    <article className={layout.page + ' ' + styles.page}>
      <div className={layout.inline}>
        <h1>Breadcrumb</h1>
        <Button
          size="sm"
          onClick={() => {
            const url = new URL(location.href)
            url.searchParams.delete('folder')
            folder.navigate('', url.href)
          }}
        >
          {zh ? '恢复路径' : 'Reset paths'}
        </Button>
      </div>
      <section>
        <h2>{zh ? '文件夹路径' : 'Folder paths'}</h2>
        <div className={layout.stack}>
          {path(
            'collection',
            [
              ['gallery', root],
              ['art', zh ? '插画收藏' : 'Illustration collection'],
              ['winter', zh ? '冬季收藏' : 'Winter collection'],
            ],
            zh ? '普通路径' : 'Collection',
          )}
          {path('deep', deep, zh ? '深层路径' : 'Deep path')}
        </div>
      </section>
      <section>
        <div className={layout.inline}>
          <h2>{zh ? '自适应折叠' : 'Responsive path'}</h2>
          <Width zh={zh} min={112} max={840} value={width} change={change} />
        </div>
        <div className={styles.resizable + ' ' + styles.path} data-surface="subtle" style={{ width }}>
          {path('fit', deep, zh ? '可调路径' : 'Adjustable path')}
        </div>
      </section>
      <section>
        <h2>{zh ? '长目录名称' : 'Long folder names'}</h2>
        <div className={layout.stack + ' ' + styles.long}>
          {path(
            'mixed',
            [
              ['gallery', root],
              ['travel', '冬季旅行素材与高分辨率插画收藏'],
              ['japan', '北海道 · 冬の風景と街並み'],
              ['night', '雪夜摄影与插画参考 · Winter landscapes 2026'],
            ],
            zh ? '混合文字' : 'Mixed names',
          )}
          {path(
            'project',
            [
              ['gallery', root],
              ['source', 'Source artwork'],
              ['final', 'WinterLandscapeIllustrationsAndPhotographyCollection2026OriginalResolution'],
            ],
            zh ? '英文长名称' : 'Long name',
          )}
        </div>
      </section>
      <section>
        <h2>{zh ? '层级与同名目录' : 'Root and repeated names'}</h2>
        <div className={layout.stack}>
          {path('single', [['gallery', root]], zh ? '根目录' : 'Root', true)}
          {path(
            'two',
            [
              ['gallery', root],
              ['art', zh ? '插画' : 'Art'],
            ],
            zh ? '两级目录' : 'Two levels',
          )}
          {path(
            'repeat',
            [
              ['gallery', root],
              ['a', zh ? '插画' : 'Art'],
              ['year', '2026'],
              ['b', zh ? '插画' : 'Art'],
            ],
            zh ? '同名目录' : 'Repeated names',
          )}
        </div>
      </section>
    </article>
  )
}
