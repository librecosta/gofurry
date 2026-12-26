import { ArrowLeftIcon } from '@phosphor-icons/react/dist/csr/ArrowLeft'
import { CaretDownIcon } from '@phosphor-icons/react/dist/csr/CaretDown'
import { CaretRightIcon } from '@phosphor-icons/react/dist/csr/CaretRight'
import { HouseIcon } from '@phosphor-icons/react/dist/csr/House'
import { CompassIcon } from '@phosphor-icons/react/dist/csr/Compass'
import { SidebarSimpleIcon } from '@phosphor-icons/react/dist/csr/SidebarSimple'
import { DotsThreeIcon } from '@phosphor-icons/react/dist/csr/DotsThree'
import { FolderIcon } from '@phosphor-icons/react/dist/csr/Folder'
import { FolderPlusIcon } from '@phosphor-icons/react/dist/csr/FolderPlus'
import { LockSimpleIcon } from '@phosphor-icons/react/dist/csr/LockSimple'
import { ImagesSquareIcon } from '@phosphor-icons/react/dist/csr/ImagesSquare'
import { UploadSimpleIcon } from '@phosphor-icons/react/dist/csr/UploadSimple'
import { MagnifyingGlassIcon } from '@phosphor-icons/react/dist/csr/MagnifyingGlass'
import { FunnelSimpleIcon } from '@phosphor-icons/react/dist/csr/FunnelSimple'
import { TagIcon } from '@phosphor-icons/react/dist/csr/Tag'
import { CheckSquareIcon } from '@phosphor-icons/react/dist/csr/CheckSquare'
import { CheckIcon } from '@phosphor-icons/react/dist/csr/Check'
import type { Demo } from './ColorLab'
import { Avatar } from '../../ui/components/Identity'
import { NavigationItem, Divider } from '../../ui/components/Layout'
import { IconButton } from '../../ui/components/Button'
import shell from '../../app/shell/Shell.module.scss'
import identity from '../../ui/components/Identity.module.scss'
import symbol from '../../assets/symbol.svg'
import { photos } from './photos'
import './workspace.scss'

type Props = Demo & {
  compact: boolean
  toggle: () => void
  selected: number
  select: (id: number) => void
  expanded: boolean
  expand: (value: boolean) => void
  sort: number
  sortBy: (id: number) => void
}

function Library({ compact, zh, expanded, expand, toggle, show }: Props) {
  const back = zh ? '返回工作台概览' : 'Back to overview'
  const all = zh ? '全部图片' : 'All images'
  const folders = zh ? '文件夹' : 'Folders'
  const list = [
    'Artwork',
    ...(expanded ? ['Characters', 'Landscapes', 'Illustrations'] : []),
    'Wallpapers',
    'References',
    'Photography',
    '海边与山野',
    'Unsorted',
  ]
  return (
    <aside className={shell.sidebar} data-compact={compact}>
      <div className={shell.scroll} data-sync="tree">
        {compact ? (
          <nav className="library">
            <IconButton aria-label={back} onClick={toggle}>
              <ArrowLeftIcon />
            </IconButton>
            <IconButton aria-current="page" aria-label={all}>
              <ImagesSquareIcon />
            </IconButton>
            <IconButton aria-label={folders} onClick={toggle}>
              <FolderIcon />
            </IconButton>
          </nav>
        ) : (
          <>
            <NavigationItem icon={<ArrowLeftIcon />}>{back}</NavigationItem>
            <Divider />
            <nav className="library">
              <a aria-current="page">
                <ImagesSquareIcon weight="duotone" />
                {all}
              </a>
              <div className="library-title">
                {folders}
                <button onClick={() => show('dialog')} aria-label={zh ? '新建文件夹' : 'New folder'}>
                  <FolderPlusIcon />
                </button>
              </div>
              <a>
                <FolderIcon weight="duotone" />
                {zh ? '根目录' : 'Root'}
              </a>
              <ul>
                {list.map((name, i) => (
                  <li key={name}>
                    <div
                      className="branch"
                      style={{ paddingInlineStart: expanded && i > 0 && i <= 3 ? 12 : 0 }}
                    >
                      {i === 0 ? (
                        <button
                          aria-label="Artwork"
                          aria-expanded={expanded}
                          onClick={() => expand(!expanded)}
                        >
                          <CaretRightIcon />
                        </button>
                      ) : (
                        <span />
                      )}
                      <a data-hover={name === 'Landscapes'}>
                        <FolderIcon weight="duotone" />
                        <bdi>{name}</bdi>
                      </a>
                      <button aria-label={name + ' …'} onClick={() => show('menu')}>
                        <DotsThreeIcon weight="bold" />
                      </button>
                    </div>
                  </li>
                ))}
              </ul>
            </nav>
          </>
        )}
      </div>
      <div className={shell.footer}>
        <IconButton
          aria-label={compact ? (zh ? '展开侧栏' : 'Expand sidebar') : zh ? '收起侧栏' : 'Collapse sidebar'}
          onClick={toggle}
        >
          <SidebarSimpleIcon weight={compact ? 'regular' : 'duotone'} />
        </IconButton>
      </div>
    </aside>
  )
}

export function GalleryScene(props: Props) {
  const { zh, compact, selected, select, panel, show, term, search, sort, sortBy } = props
  const title = zh ? '图库' : 'Gallery'
  const more = zh ? '管理标签' : 'Manage tags'
  const sorts = zh ? ['最新优先', '最早优先', '文件名'] : ['Newest first', 'Oldest first', 'Filename']
  return (
    <div className="color-workspace" data-compact={compact}>
      <header className={shell.header} data-workspace-header="" data-compact={compact}>
        <a className={shell.brand}>
          <img alt="GoFurry" src={symbol} />
          <strong>Workspace</strong>
        </a>
        <nav className={shell.products}>
          <a>
            <HouseIcon />
            {zh ? '主站' : 'Main'}
          </a>
          <a>
            <CompassIcon />
            {zh ? '起始页' : 'Start'}
          </a>
        </nav>
        <div className={shell.tools}>
          <button
            className={identity.trigger}
            aria-expanded={panel === 'account'}
            onClick={() => show('account')}
          >
            <Avatar src={photos[1].src} />
            <bdi>Hazel Lin</bdi>
            <CaretDownIcon />
          </button>
        </div>
      </header>
      <div className={shell.layout} data-compact={compact}>
        <Library {...props} />
        <main className="gallery" data-sync="content">
          <div className="heading">
            <h1>{title}</h1>
            <span>
              <LockSimpleIcon />
              {zh ? '仅自己可见' : 'Private'}
            </span>
            <button className="new-folder" onClick={() => show('dialog')}>
              <FolderPlusIcon />
              {zh ? '新建文件夹' : 'New folder'}
            </button>
          </div>
          <section className="uploads">
            <div className="drop">
              <button onClick={() => show('dialog')}>
                <UploadSimpleIcon />
                {zh ? '上传图片' : 'Upload images'}
              </button>
              <span>{zh ? '拖入图片 · 根目录' : 'Drop images here · Root'}</span>
              <div className="space">
                {zh
                  ? '已用 36.40 MB / 100 MB · 可用 63.60 MB'
                  : '36.40 MB / 100 MB used · 63.60 MB available'}
              </div>
            </div>
          </section>
          <div className="tool-row search-tools">
            <label className="search-field">
              <MagnifyingGlassIcon />
              <input
                type="search"
                placeholder={zh ? '搜索图片' : 'Search images'}
                value={term}
                onChange={e => search(e.target.value)}
              />
            </label>
            <button data-menu-anchor="menu" onClick={() => show('menu')}>
              <FunnelSimpleIcon />
              {zh ? '筛选' : 'Filters'}
            </button>
            <select
              aria-label={zh ? '排序' : 'Sort'}
              value={sort}
              onChange={e => sortBy(Number(e.target.value))}
            >
              {sorts.map((s, i) => (
                <option key={s} value={i}>
                  {s}
                </option>
              ))}
            </select>
            <button onClick={() => show('menu')}>
              <TagIcon />
              {more}
            </button>
            <button onClick={() => select(selected === -1 ? 1 : -1)}>
              <CheckSquareIcon />
              {zh ? '选择图片' : 'Select images'}
            </button>
          </div>
          <div className="photos">
            {photos.map(({ src, name, width, height }, i) => {
              const ratio = width / height
              return (
                <button
                  key={name}
                  aria-pressed={selected === i}
                  onClick={() => select(selected === i ? -1 : i)}
                  style={{
                    flexGrow: ratio * 10,
                    flexBasis: 'min(' + ratio * 190 + 'px, ' + ratio * 34 + 'vw)',
                    maxWidth: 'min(100%, ' + ratio * 266 + 'px)',
                    aspectRatio: String(ratio),
                  }}
                >
                  <div className="asset">
                    <img src={src} alt={name} draggable={false} />
                  </div>
                  {selected === i && (
                    <span className="pick">
                      <CheckIcon weight="bold" />
                    </span>
                  )}
                </button>
              )
            })}
          </div>
        </main>
      </div>
    </div>
  )
}
