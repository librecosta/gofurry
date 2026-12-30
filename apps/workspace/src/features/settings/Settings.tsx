import { PrivacyField } from '../gallery/uploads/PrivacyField'
import { ShieldIcon } from '@phosphor-icons/react/dist/csr/Shield'
import { useEffect, useRef, type MouseEvent, type ReactNode } from 'react'
import { ArrowLeftIcon } from '@phosphor-icons/react/dist/csr/ArrowLeft'
import { BookOpenIcon } from '@phosphor-icons/react/dist/csr/BookOpen'
import { GearIcon } from '@phosphor-icons/react/dist/csr/Gear'
import { ImagesSquareIcon } from '@phosphor-icons/react/dist/csr/ImagesSquare'
import { HardDriveIcon } from '@phosphor-icons/react/dist/csr/HardDrive'
import { ListIcon } from '@phosphor-icons/react/dist/csr/List'
import { SquaresFourIcon } from '@phosphor-icons/react/dist/csr/SquaresFour'
import { follow, navigate, overviewPath } from '../../app/routes/navigation'
import { introduction } from '../guide/registry'
import { settingsPaths, type Section } from '../../app/routes/paths'
import { GeneralFields } from '../../app/shell/menus'
import { useMobile } from '../../app/shell/useMobile'
import { copy, defaultLanguage, type Locale, type usePreferences } from '../../i18n/preferences'
import {
  folderSorts,
  imageSorts,
  pageSizes,
  useGalleryPreferences,
  type GalleryOptions,
} from '../../i18n/galleryPreferences'
import { NavGroup, NavItem, NavSeparator } from '../../ui/navigation/SidebarNavigation'
import { Button, IconButton } from '../../ui/actions/Actions'
import { Tooltip } from '../../ui/floating/Tooltip'
import { PageHeader } from '../../ui/components/PageHeader'
import { ScrollArea } from '../../ui/components/ScrollArea'
import { SegmentedControl } from '../../ui/choices/SegmentedControl'
import { Select } from '../../ui/fields/Select'
import { sizes } from '../../ui/components/ThumbnailSize'
import { galleryText } from '../gallery/folders/gallery-text'
import { imageText } from '../gallery/images/image-text'
import { organizeText } from '../gallery/organize/organize-text'
import { StorageDetails, type StorageProps } from './StorageDetails'
import styles from './Settings.module.scss'

type Navigation = { locale: Locale; close?: () => void }
export function GalleryGuideTool({ locale }: { locale: Locale }) {
  const label = locale === 'zh' ? '使用指南' : 'User guide'
  return (
    <Tooltip label={label} side="right">
      <IconButton size="lg" aria-label={label} onClick={() => navigate(introduction('gallery', locale))}>
        <BookOpenIcon />
      </IconButton>
    </Tooltip>
  )
}
export function SettingsLink({ locale, close }: Navigation) {
  const mobile = useMobile()
  if (mobile && !close) return null
  return (
    <div className={close ? undefined : styles.link}>
      <NavItem
        icon={BookOpenIcon}
        label={locale === 'zh' ? '使用指南' : 'User guide'}
        href={introduction('workspace', locale)}
        onClick={(event: MouseEvent<HTMLAnchorElement>) => follow(event, close)}
      />
      <NavItem
        icon={GearIcon}
        label={copy[locale].settings}
        href={settingsPaths.general}
        onClick={(event: MouseEvent<HTMLAnchorElement>) => follow(event, close)}
      />
    </div>
  )
}
function titles(locale: Locale) {
  const text = copy[locale]
  return {
    general: text.general,
    gallery: text.privateGallery,
    storage: text.storage,
    data: locale === 'zh' ? '数据管理' : 'Data management',
  }
}
export function Categories({ section, locale, close }: Navigation & { section: Section }) {
  const labels = titles(locale)
  return (
    <>
      <NavItem
        icon={ArrowLeftIcon}
        label={copy[locale].back}
        href={overviewPath}
        onClick={e => follow(e, close)}
      />
      <NavSeparator />
      <NavGroup>
        {(['general', 'gallery', 'storage', 'data'] as const).map(key => (
          <NavItem
            key={key}
            label={labels[key]}
            current={section === key}
            icon={
              { general: GearIcon, gallery: ImagesSquareIcon, storage: HardDriveIcon, data: ShieldIcon }[key]
            }
            href={settingsPaths[key]}
            onClick={(event: MouseEvent<HTMLAnchorElement>) => follow(event, close)}
          />
        ))}
      </NavGroup>
    </>
  )
}
function Row({ label, hint, children }: { label: string; hint?: string; children: ReactNode }) {
  return (
    <div>
      <span>{label}</span>
      {children}
      {hint && <p>{hint}</p>}
    </div>
  )
}
function GalleryFields({ locale }: { locale: Locale }) {
  const p = useGalleryPreferences(),
    zh = locale === 'zh',
    paged = p.browseMode === 'pagination'
  const folder = galleryText[locale],
    images = imageText[locale],
    text = organizeText[locale]
  const mode = zh ? '浏览模式' : 'Browsing mode',
    size = zh ? '每页图片数量' : 'Images per page',
    order = zh ? '图片排序' : 'Image order',
    folders = zh ? '文件夹排序' : 'Folder order'
  return (
    <>
      <h2>{zh ? '浏览' : 'Browsing'}</h2>
      <div className={styles.rows}>
        <Row
          label={mode}
          hint={
            paged
              ? zh
                ? '按页浏览，可直接跳到指定页。'
                : 'Jump directly to any page.'
              : zh
                ? '接近底部时自动加载更多图片。'
                : 'Load more images as you scroll.'
          }
        >
          <SegmentedControl
            label={mode}
            layout="equal"
            className={styles.mode}
            value={p.browseMode}
            onValueChange={v => v && p.update('browseMode', v)}
            options={[
              { value: 'continuous', label: zh ? '连续滚动' : 'Continuous scrolling' },
              { value: 'pagination', label: zh ? '分页浏览' : 'Pagination' },
            ]}
          />
        </Row>
        {paged && (
          <Row label={size}>
            <SegmentedControl
              layout="equal"
              label={size}
              value={String(p.pageSize)}
              onValueChange={v => v && p.update('pageSize', Number(v) as GalleryOptions['pageSize'])}
              options={pageSizes.map(n => ({ value: String(n), label: String(n) }))}
            />
          </Row>
        )}
      </div>
      <h2>{zh ? '显示' : 'Display'}</h2>
      <div className={styles.rows}>
        <Row label={zh ? '动态图片' : 'Animated images'}>
          <SegmentedControl
            label={zh ? '动态图片' : 'Animated images'}
            layout="equal"
            value={p.playback}
            onValueChange={v => v && p.update('playback', v)}
            options={[
              { value: 'manual', label: zh ? '手动播放' : 'Manual' },
              { value: 'hover', label: zh ? '悬停播放' : 'On hover' },
            ]}
          />
        </Row>
        <Row label={zh ? '上传元数据' : 'Upload metadata'} hint={zh ? '仅用于此浏览器中的当前账号。' : 'Only for this account in this browser.'}>
          <PrivacyField hideLabel locale={locale} value={p.privacy} onChange={v => p.update('privacy', v)} />
        </Row>
        <Row label={images.view}>
          <SegmentedControl
            layout="equal"
            label={images.view}
            value={p.view}
            onValueChange={v => v && p.update('view', v)}
            options={[
              { value: 'grid', label: zh ? '网格' : 'Grid', icon: <SquaresFourIcon /> },
              { value: 'list', label: zh ? '列表' : 'List', icon: <ListIcon /> },
            ]}
          />
        </Row>
        <Row label={images.sizeTitle} hint={zh ? '仅影响网格视图。' : 'Applies to the grid only.'}>
          <SegmentedControl
            label={images.sizeTitle}
            layout="equal"
            value={p.thumbnailSize}
            onValueChange={v => v && p.update('thumbnailSize', v)}
            options={sizes(zh)}
          />
        </Row>
      </div>
      <h2>{zh ? '排序' : 'Sorting'}</h2>
      <div className={styles.rows}>
        <Row label={folders}>
          <Select
            label={folders}
            hideLabel
            value={p.folderSort}
            onValueChange={v => p.update('folderSort', v as GalleryOptions['folderSort'])}
            options={folderSorts.map(key => ({ value: key, label: folder[key] }))}
          />
        </Row>
        <Row label={order}>
          <Select
            label={order}
            hideLabel
            value={p.imageSort}
            onValueChange={v => p.update('imageSort', v as GalleryOptions['imageSort'])}
            options={imageSorts.map(key => ({ value: key, label: text[key] }))}
          />
        </Row>
      </div>
    </>
  )
}

export function SettingsPage({
  preferences,
  section,
  ...storage
}: { preferences: ReturnType<typeof usePreferences>; section: Section } & Omit<StorageProps, 'locale'>) {
  const { locale, theme, scrollBehavior } = preferences,
    text = copy[locale],
    title = titles(locale)[section]
  const p = useGalleryPreferences(),
    general = section === 'general'
  const main = useRef<HTMLElement>(null)
  useEffect(() => {
    main.current?.querySelector('h1')?.focus({ preventScroll: true })
  }, [])
  const reset = () => {
    if (!general) return p.restore()
    preferences.changeLocale(defaultLanguage())
    preferences.changeTheme('system')
    preferences.changeScrollBehavior('compact')
  }
  const unchanged = general
    ? locale === defaultLanguage() && theme === 'system' && scrollBehavior === 'compact'
    : p.isDefault
  return (
    <main ref={main} className={styles.main} data-workspace-design="" data-surface="canvas">
      <ScrollArea label={text.settings} className={styles.scroll}>
        <div className={styles.panel}>
          <PageHeader
            as="h1"
            headingTabIndex={-1}
            title={title}
            actions={
              (general || section === 'gallery') && (
                <Button variant="ghost" disabled={unchanged} onClick={reset}>
                  {text.restore}
                </Button>
              )
            }
            className={scrollBehavior === 'pinned' ? styles.fixed : undefined}
          />
          {general ? (
            <GeneralFields {...preferences} className={styles.rows} />
          ) : section === 'gallery' ? (
            <GalleryFields locale={locale} />
          ) : (
            <StorageDetails manage={section === 'data'} {...storage} locale={locale} />
          )}
        </div>
      </ScrollArea>
    </main>
  )
}
