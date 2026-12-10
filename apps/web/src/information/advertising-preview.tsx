import { useState } from 'react'
import { MagnifyingGlassIcon } from '@phosphor-icons/react/dist/ssr/MagnifyingGlass'
import { houseAdvertisement } from '../home/advertisements'
import type { Locale, Region } from '../locale-path'
import { advertisementFormats, type AdvertisementFormat } from '../main/ui/linked-media'
import { Tabs } from '../main/ui/navigation'
import { SelectField } from '../main/ui/picker-fields'
import styles from './advertising.module.scss'

const formats = {
  portrait: { ...advertisementFormats.portrait, ratio: '4:5', name: 'Portrait' },
  compact: { ...advertisementFormats.compact, ratio: '3:1', name: 'Compact' },
  wide: { ...advertisementFormats.wide, ratio: '4:1', name: 'Wide' },
  content: { ...advertisementFormats.wide, ratio: '4:1', name: 'Sponsored Content' },
} as const

type Context = { locale: Locale; region: Region }
type Localized = Record<Locale, string>
type Layout = 'home-lead' | 'home-banner' | 'directory' | 'profile' | 'overview' | 'showcase'
type Placement = {
  id: string
  title: Localized
  position: Localized
  layout: Layout
  formats: readonly [keyof typeof formats, ...(keyof typeof formats)[]]
}
type PlacementGroup = { id: string; title: Localized; placements: readonly [Placement, ...Placement[]] }

const directoryPosition = {
  zh: '宽屏位于左侧筛选区上方，窄屏位于标题与搜索之间。',
  en: 'Above the filters on wide screens. Between the title and search on smaller screens.',
}
const profilePosition = {
  zh: '宽屏位于右侧资料栏顶部，窄屏移至正文之前。',
  en: 'At the top of the right-hand rail on wide screens. Before the main content on smaller screens.',
}

const groups: readonly PlacementGroup[] = [
  { id: 'home', title: { zh: '首页展示广告', en: 'Home display' }, placements: [
    { id: 'home.lead', title: { zh: '首页', en: 'Home' }, layout: 'home-lead', formats: ['portrait', 'compact'],
      position: { zh: '首页焦点区左栏，手机端位于焦点轮播上方。', en: 'In the left rail of the home lead. Above the featured carousel on phones.' } },
  ] },
  { id: 'sites', title: { zh: '网站频道广告', en: 'Sites channel' }, placements: [
    { id: 'sites.directory', title: { zh: '网站目录', en: 'Sites Directory' }, layout: 'directory', formats: ['compact', 'wide'], position: directoryPosition },
    { id: 'sites.overview', title: { zh: '网站概览', en: 'Sites Overview' }, layout: 'overview', formats: ['compact'],
      position: { zh: '网站概览的热门排行上方。', en: 'Above the trending sites list on the Sites Overview.' } },
    { id: 'sites.profile', title: { zh: '网站详情', en: 'Site Profile' }, layout: 'profile', formats: ['compact', 'wide'], position: profilePosition },
    { id: 'sites.yearbook', title: { zh: '个体网站年鉴', en: 'Individual Site Yearbook' }, layout: 'profile', formats: ['compact', 'wide'],
      position: { zh: '单个网站年鉴的资料栏顶部，窄屏移至正文之前。', en: 'At the top of the individual site yearbook rail. Before the report on smaller screens.' } },
  ] },
  { id: 'games', title: { zh: '游戏频道广告', en: 'Games channel' }, placements: [
    { id: 'games.directory', title: { zh: '游戏目录', en: 'Games Directory' }, layout: 'directory', formats: ['compact', 'wide'], position: directoryPosition },
    { id: 'games.overview.sidebar', title: { zh: '游戏概览侧栏', en: 'Games Overview rail' }, layout: 'overview', formats: ['compact'],
      position: { zh: '游戏概览热门列表下方、即将发行列表上方。', en: 'Between Trending and Coming Soon on the Games Overview.' } },
    { id: 'games.profile', title: { zh: '游戏详情', en: 'Game Profile' }, layout: 'profile', formats: ['compact', 'wide'], position: profilePosition },
  ] },
  { id: 'sponsored', title: { zh: '赞助内容', en: 'Sponsored content' }, placements: [
    { id: 'home.banner', title: { zh: '首页焦点轮播', en: 'Home featured carousel' }, layout: 'home-banner', formats: ['content'],
      position: { zh: '首页焦点轮播内，赞助条目会显示「赞助推广」标识。', en: 'A slide in the home featured carousel, marked Sponsored.' } },
    { id: 'games.overview.showcase', title: { zh: '游戏推荐轮播', en: 'Games Showcase' }, layout: 'showcase', formats: ['content'],
      position: { zh: '游戏概览的推荐轮播内，赞助条目会显示「赞助推广」标识。', en: 'A slide in the Games Overview showcase, marked Sponsored.' } },
  ] },
]

const copy = {
  zh: {
    page: '预览位置', sample: '示意预览', home: '首页', sites: '网站', games: '游戏', ad: '广告', sponsored: '赞助推广',
    featured: '焦点轮播', trending: '热门', filters: '筛选条件', search: '搜索目录', results: '目录结果', overview: '页面内容',
    formatUse: { portrait: '平板及桌面', compact: '手机', wide: '平板', content: '' },
  },
  en: {
    page: 'Preview placement', sample: 'Placement preview', home: 'Home', sites: 'Sites', games: 'Games', ad: 'AD', sponsored: 'Sponsored',
    featured: 'Featured carousel', trending: 'Trending', filters: 'Filters', search: 'Search directory', results: 'Directory results', overview: 'Page content',
    formatUse: { portrait: 'Tablet and desktop', compact: 'Phone', wide: 'Tablet', content: '' },
  },
} as const

export function AdvertisingPreview({ locale, region }: Context) {
  return <Tabs.Root defaultValue="home" className={styles.preview}>
    <Tabs.List aria-labelledby="advertising-placements">
      {groups.map(group => <Tabs.Tab key={group.id} value={group.id}>{group.title[locale]}</Tabs.Tab>)}
    </Tabs.List>
    {groups.map(group => <Tabs.Panel key={group.id} value={group.id}>
      <PlacementPreview placements={group.placements} locale={locale} region={region} />
    </Tabs.Panel>)}
  </Tabs.Root>
}

function PlacementPreview({ placements, locale, region }: Context & { placements: PlacementGroup['placements'] }) {
  const [selected, setSelected] = useState(placements[0].id)
  const placement = placements.find(item => item.id === selected) ?? placements[0]
  const text = copy[locale]
  return <div className={styles.previewPanel}>
    {placements.length > 1 && <div className={styles.placementPicker}>
      <SelectField label={text.page} hideLabel size="compact" value={selected} onValueChange={value => { if (value) setSelected(value) }}
        options={placements.map(({ id, title }) => ({ value: id, label: title[locale] }))} />
    </div>}
    <figure className={styles.previewFigure}>
      <div className={styles.previewFrame} aria-hidden="true">
        <div className={styles.masthead}>
          <img src="/brand/gofurry-horizontal.svg" width={88} height={22} alt="" />
          <span>{text.home}</span><span>{text.sites}</span><span>{text.games}</span>
          <MagnifyingGlassIcon size={14} />
        </div>
        <PreviewScene placement={placement} locale={locale} region={region} />
      </div>
      <figcaption><strong>{text.sample}</strong><span>{placement.position[locale]}</span></figcaption>
    </figure>
    <dl className={styles.specifications}>
      {placement.formats.map(format => {
        const { name, width, height, ratio } = formats[format]
        const use = format === 'compact' && placement.formats.includes('wide')
          ? locale === 'zh' ? '手机及桌面' : 'Phone and desktop'
          : placement.formats.length > 1 ? text.formatUse[format] : ''
        return <div key={format}>
          <dt>{name}{use && <span>{use}</span>}</dt>
          <dd>{width} × {height} px · {ratio}</dd>
        </div>
      })}
    </dl>
  </div>
}

function PreviewScene({ placement, locale, region }: Context & { placement: Placement }) {
  const { layout, title } = placement
  const text = copy[locale]
  const creative = <PreviewCreative placement={placement} locale={locale} region={region} />
  const home = layout === 'home-lead' || layout === 'home-banner'
  return <div className={styles.scene} data-layout={layout}>
    {!home && <div className={styles.sceneTitle}>{title[locale]}</div>}
    {home ? <>
      <div className={styles.homeRail}>{layout === 'home-lead' ? creative : <PreviewBlocks count={3} />}</div>
      <div className={styles.homeFeature}>{layout === 'home-banner' ? creative : <div className={styles.feature}>{text.featured}</div>}</div>
      <div className={styles.homeContext}><PreviewBlocks label={text.trending} count={4} /></div>
    </> : layout === 'directory' ? <>
      <div className={styles.directoryRail}>{creative}<PreviewBlocks label={text.filters} count={4} /></div>
      <div className={styles.directorySearch}><MagnifyingGlassIcon size={14} />{text.search}</div>
      <div className={styles.directoryResults}><PreviewBlocks label={text.results} count={6} tiles /></div>
    </> : <>
      <div className={styles.channelContent}>
        {layout === 'showcase' ? creative : <PreviewBlocks label={text.overview} count={4} tiles={layout === 'overview'} />}
      </div>
      <div className={styles.channelRail}>
        {placement.id === 'games.overview.sidebar' && <PreviewBlocks label={text.trending} count={2} />}
        {layout !== 'showcase' && creative}
        <PreviewBlocks label={layout === 'showcase' || placement.id === 'sites.overview' ? text.trending : undefined} count={3} />
      </div>
    </>}
    {home && <div className={styles.homeResults}><PreviewBlocks tiles count={5} /></div>}
  </div>
}

function PreviewBlocks({ label, count, tiles }: { label?: string; count: number; tiles?: boolean }) {
  return <div className={styles.blocks}>
    {label && <span>{label}</span>}
    <div className={tiles ? styles.tiles : styles.lines}>
      {Array.from({ length: count }, (_, index) => <span key={index} />)}
    </div>
  </div>
}

function PreviewCreative({ placement, locale, region }: Context & { placement: Placement }) {
  const primary = placement.formats[0]
  const format: AdvertisementFormat = primary === 'content' ? 'wide' : primary
  const artwork = houseAdvertisement(format, locale, region)
  const responsive = primary === 'portrait' ? { format: 'compact', media: '(width < 768px)' } as const
    : placement.formats.includes('wide') ? { format: 'wide', media: '(768px <= width < 1024px)' } as const : undefined

  // Keep the illustration separate from linked-media delivery and interaction tracking.
  return <div className={styles.previewCreative}>
    <picture>
      {responsive && <source media={responsive.media} srcSet={houseAdvertisement(responsive.format, locale, region).src}
        {...advertisementFormats[responsive.format]} />}
      <img src={artwork.src} {...advertisementFormats[format]} alt="" />
    </picture>
    <span className={styles.adLabel}>{primary === 'content' ? copy[locale].sponsored : copy[locale].ad}</span>
  </div>
}
