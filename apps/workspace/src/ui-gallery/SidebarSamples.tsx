import { useId, useState } from 'react'
import { SquaresFourIcon } from '@phosphor-icons/react/dist/csr/SquaresFour'
import { ImagesSquareIcon } from '@phosphor-icons/react/dist/csr/ImagesSquare'
import { MonitorIcon } from '@phosphor-icons/react/dist/csr/Monitor'
import { PaperPlaneTiltIcon } from '@phosphor-icons/react/dist/csr/PaperPlaneTilt'
import { PaintBrushIcon } from '@phosphor-icons/react/dist/csr/PaintBrush'
import { UsersThreeIcon } from '@phosphor-icons/react/dist/csr/UsersThree'
import { HardDriveIcon } from '@phosphor-icons/react/dist/csr/HardDrive'
import { SlidersHorizontalIcon } from '@phosphor-icons/react/dist/csr/SlidersHorizontal'
import { CloudSlashIcon } from '@phosphor-icons/react/dist/csr/CloudSlash'
import { ArrowLeftIcon } from '@phosphor-icons/react/dist/csr/ArrowLeft'
import { FolderIcon } from '@phosphor-icons/react/dist/csr/Folder'
import { FolderPlusIcon } from '@phosphor-icons/react/dist/csr/FolderPlus'
import { SidebarSimpleIcon } from '@phosphor-icons/react/dist/csr/SidebarSimple'
import { Button, IconButton } from '../ui/actions/Actions'
import { Drawer } from '../ui/floating/Drawer'
import { Tooltip } from '../ui/floating/Tooltip'
import {
  NavGroup,
  NavItem,
  NavSectionHeader,
  NavSeparator,
  SidebarNavigation,
} from '../ui/navigation/SidebarNavigation'
import { Breadcrumb } from '../ui/navigation/Breadcrumb'
import { Tabs } from '../ui/navigation/Tabs'
import { follow } from '../ui/navigation/links'
import { useDestination } from './useDestination'
import { photos } from './previews/photos'
import layout from './Containers.module.scss'
import styles from './SidebarSamples.module.scss'

type Sample = { zh: boolean }
type DirectoryProps = Sample & { page: ReturnType<typeof useDestination>; close?: () => void }

function labels(zh: boolean) {
  return zh ? { expand: '展开侧栏', collapse: '收起侧栏' } : undefined
}

function Directory({ zh, page, close }: DirectoryProps) {
  const current = page.current ?? 'gallery'
  function destination(id: string) {
    return {
      href: page.href(id),
      current: current === id,
      onClick: (e: React.MouseEvent<HTMLAnchorElement>) =>
        follow(e, id, (key, url) => {
          page.navigate(key, url)
          close?.()
        }),
    }
  }
  return (
    <>
      <NavGroup>
        <NavItem icon={SquaresFourIcon} label={zh ? '工作台概览' : 'Overview'} {...destination('overview')} />
      </NavGroup>
      <NavSeparator />
      <NavGroup title={zh ? '个人空间' : 'Personal space'}>
        <NavItem
          icon={ImagesSquareIcon}
          label={zh ? '私人图库' : 'Private gallery'}
          count={128}
          {...destination('gallery')}
        />
        <NavItem
          icon={MonitorIcon}
          label={zh ? '壁纸池' : 'Wallpaper pool'}
          count={0}
          {...destination('wallpapers')}
        />
      </NavGroup>
      <NavGroup title={zh ? '内容管理' : 'Content'}>
        <NavItem
          icon={PaperPlaneTiltIcon}
          label={zh ? '我的投稿' : 'Submissions'}
          count={6}
          {...destination('submissions')}
        />
        <NavItem
          icon={PaintBrushIcon}
          label={zh ? '我的作品' : 'My artwork'}
          count={24}
          {...destination('artwork')}
        />
        <NavItem
          icon={UsersThreeIcon}
          label={zh ? '协作素材与参考文件 · Shared resources' : 'Shared resources and reference collections'}
          count={12}
          {...destination('shared')}
        />
      </NavGroup>
      <NavGroup title={zh ? '工作台' : 'Workspace'}>
        <NavItem icon={HardDriveIcon} label={zh ? '存储管理' : 'Storage'} {...destination('storage')} />
        <NavItem
          icon={SlidersHorizontalIcon}
          label={zh ? '偏好设置' : 'Preferences'}
          {...destination('preferences')}
        />
        <NavItem
          icon={CloudSlashIcon}
          label={zh ? '离线缓存' : 'Offline cache'}
          {...destination('offline')}
          disabled
        />
      </NavGroup>
    </>
  )
}

function Example({ title, zh, page }: DirectoryProps & { title: string }) {
  const [collapsed, set] = useState(false)
  return (
    <section>
      <h2>{title}</h2>
      <div className={styles.frame}>
        <SidebarNavigation
          label={title}
          collapsed={collapsed}
          onCollapsedChange={set}
          toggleLabels={labels(zh)}
        >
          <Directory zh={zh} page={page} />
        </SidebarNavigation>
      </div>
    </section>
  )
}

function Mobile({ zh, page }: DirectoryProps) {
  const [open, set] = useState(false)
  const title = zh ? '工作台导航' : 'Workspace navigation'
  return (
    <Drawer
      title={title}
      side="left"
      size="sm"
      closeLabel={zh ? '关闭' : 'Close'}
      open={open}
      onOpenChange={set}
      trigger={
        <Button size="sm" icon={<SidebarSimpleIcon />}>
          {zh ? '打开左侧抽屉' : 'Open left drawer'}
        </Button>
      }
    >
      <SidebarNavigation className={styles.mobile} label={zh ? '产品目录' : 'Product directory'}>
        <Directory zh={zh} page={page} close={() => set(false)} />
      </SidebarNavigation>
    </Drawer>
  )
}

function GalleryNavigation({ zh }: Sample) {
  const page = useDestination('place')
  const [collapsed, set] = useState(false)
  const [expanded, show] = useState(true)
  const [added, add] = useState(0)
  const groupId = useId()
  const heading = zh ? '文件夹' : 'Folders'
  const create = zh ? '新建文件夹' : 'New folder'
  const all = zh ? '全部图片' : 'All images'
  const overview = zh ? '返回工作台概览' : 'Back to overview'
  const folders = [
    { id: 'root', label: zh ? '根目录' : 'Root folder' },
    { id: 'art', label: zh ? '插画收藏' : 'Illustrations' },
    { id: 'wallpaper', label: zh ? '壁纸素材' : 'Wallpaper sources' },
    { id: 'winter', label: zh ? '冬季收藏' : 'Winter collection' },
    ...Array.from({ length: added }, (_, i) => ({ id: 'new-' + i, label: create + ' ' + (i + 1) })),
  ]
  const current =
    page.current && (['overview', 'all'].includes(page.current) || folders.some(f => f.id === page.current))
      ? page.current
      : 'art'
  const folder = folders.find(f => f.id === current)
  function link(id: string) {
    return {
      href: page.href(id),
      current: current === id,
      onClick: (e: React.MouseEvent<HTMLAnchorElement>) => follow(e, id, page.navigate),
    }
  }
  const crumbs = [
    { id: 'overview', label: zh ? '概览' : 'Overview' },
    { id: 'all', label: zh ? '私人图库' : 'Private gallery' },
  ]
  if (folder) {
    if (folder.id !== 'root') crumbs.push(folders[0])
    crumbs.push(folder)
  }
  return (
    <section className={styles.gallery}>
      <h2>{zh ? '图库导航' : 'Gallery navigation'}</h2>
      <div className={styles.workspace}>
        <SidebarNavigation
          label={zh ? '图库目录' : 'Gallery directory'}
          collapsed={collapsed}
          onCollapsedChange={set}
          toggleLabels={labels(zh)}
        >
          <NavGroup>
            <NavItem {...link('overview')} icon={ArrowLeftIcon} label={overview} />
          </NavGroup>
          <NavSeparator />
          <NavGroup>
            <NavItem {...link('all')} icon={ImagesSquareIcon} label={all} count={128} />
          </NavGroup>
          {collapsed ? (
            <NavGroup>
              <NavItem
                icon={FolderIcon}
                label={heading}
                active={!!folder}
                aria-expanded={false}
                onClick={() => {
                  show(true)
                  set(false)
                }}
              />
            </NavGroup>
          ) : (
            <div>
              <NavSectionHeader
                title={heading}
                disclosure={{ expanded, controls: groupId, onChange: show }}
                action={
                  <Tooltip label={create} side="right">
                    <IconButton
                      aria-label={create}
                      size="xs"
                      onClick={() => {
                        add(n => n + 1)
                        show(true)
                      }}
                    >
                      <FolderPlusIcon />
                    </IconButton>
                  </Tooltip>
                }
              />
              <div id={groupId} hidden={!expanded}>
                <NavGroup>
                  {folders.map(item => (
                    <NavItem key={item.id} {...link(item.id)} label={item.label} icon={FolderIcon} />
                  ))}
                </NavGroup>
              </div>
            </div>
          )}
        </SidebarNavigation>
        <div className={styles.content}>
          <Breadcrumb
            label={zh ? '当前位置' : 'Current location'}
            current={current}
            items={crumbs.map(c => ({ ...c, href: page.href(c.id) }))}
            onNavigate={page.navigate}
            overflowLabel={zh ? '上级路径' : 'Parent folders'}
          />
          <Tabs
            label={zh ? '图片详情' : 'Image details'}
            scrollLabels={zh ? { previous: '向左滚动', next: '向右滚动' } : undefined}
            items={[
              {
                value: 'info',
                label: zh ? '基本信息' : 'Information',
                panel: (
                  <div className={styles.preview}>
                    <img src={photos[0].src} alt="" />
                    <span>
                      {zh ? '冬日山巅' : 'Winter summit'}
                      <small>480 × 270 px · WebP</small>
                    </span>
                  </div>
                ),
              },
              { value: 'source', label: zh ? '来源信息' : 'Source', panel: zh ? '本地导入' : 'Local import' },
              {
                value: 'tags',
                label: zh ? '标签管理' : 'Manage tags',
                panel: zh ? '狐狸、山景、日落' : 'Fox, mountains, sunset',
              },
              {
                value: 'display',
                label: zh ? '显示设置' : 'Display settings',
                panel: zh ? '适应窗口 · 原始比例' : 'Fit to window · Original aspect ratio',
              },
            ]}
          />
          {added > 0 && (
            <output className={layout.meta}>
              {zh ? '示例已添加' : 'Added to example'} · {create} {added}
            </output>
          )}
        </div>
      </div>
    </section>
  )
}

export function SidebarSamples({ zh }: Sample) {
  const page = useDestination('product')
  return (
    <article className={layout.page + ' ' + styles.page}>
      <div className={layout.inline}>
        <h1>Sidebar Navigation</h1>
        <Mobile zh={zh} page={page} />
      </div>
      <div className={styles.examples}>
        <div className={styles.comparison}>
          <Example title="A · Neutral Surface" zh={zh} page={page} />
          <div className={styles.brand}>
            <Example title="B · Brand Soft" zh={zh} page={page} />
          </div>
        </div>
        <GalleryNavigation zh={zh} />
      </div>
    </article>
  )
}
