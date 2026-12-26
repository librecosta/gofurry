import { useState, type ReactElement, type ReactNode } from 'react'
import { ImageIcon } from '@phosphor-icons/react/dist/csr/Image'
import { DownloadSimpleIcon } from '@phosphor-icons/react/dist/csr/DownloadSimple'
import { LinkSimpleIcon } from '@phosphor-icons/react/dist/csr/LinkSimple'
import { MonitorIcon } from '@phosphor-icons/react/dist/csr/Monitor'
import { PencilSimpleIcon } from '@phosphor-icons/react/dist/csr/PencilSimple'
import { FolderSimpleIcon } from '@phosphor-icons/react/dist/csr/FolderSimple'
import { FolderPlusIcon } from '@phosphor-icons/react/dist/csr/FolderPlus'
import { UploadSimpleIcon } from '@phosphor-icons/react/dist/csr/UploadSimple'
import { TrashIcon } from '@phosphor-icons/react/dist/csr/Trash'
import { TagIcon } from '@phosphor-icons/react/dist/csr/Tag'
import { DotsThreeIcon } from '@phosphor-icons/react/dist/csr/DotsThree'
import { ArrowsDownUpIcon } from '@phosphor-icons/react/dist/csr/ArrowsDownUp'
import { EyeIcon } from '@phosphor-icons/react/dist/csr/Eye'
import { CaretDownIcon } from '@phosphor-icons/react/dist/csr/CaretDown'
import { ArrowBendUpRightIcon } from '@phosphor-icons/react/dist/csr/ArrowBendUpRight'
import { FolderOpenIcon } from '@phosphor-icons/react/dist/csr/FolderOpen'
import { Button, IconButton } from '../ui/actions/Actions'
import { ActionRow } from '../ui/actions/ActionRow'
import { TextField } from '../ui/fields/TextField'
import {
  Menu,
  ContextMenu,
  MenuItem,
  MenuLabel,
  MenuGroup,
  MenuSeparator,
  MenuCheckboxItem,
  MenuRadioGroup,
  MenuRadioItem,
  Submenu,
  MenuPanel,
  MenuRow,
  type MenuItemProps,
} from '../ui/floating/Menu'
import fox from './previews/images/tundra.jpg'
import layout from './Containers.module.scss'
import styles from './MenuSamples.module.scss'

type Sample = { zh: boolean }
type Demo = Sample & { run: (action: string) => void }

function useFeedback(zh: boolean) {
  const [last, setLast] = useState({ name: '', count: 0 })
  function run(name: string) {
    setLast(previous => ({ name, count: previous.count + 1 }))
  }
  const feedback = (
    <output className={layout.meta}>
      {last.count
        ? (zh ? '模拟操作' : 'Preview') + ' · ' + last.name + ' · ' + last.count
        : zh
          ? '仅在本页演示，不会更改文件。'
          : 'Local preview only. Files stay unchanged.'}
    </output>
  )
  return { feedback, run }
}

function ImageActions({ zh, run, className }: Sample & { run?: Demo['run']; className?: string }) {
  const command = (props: Pick<MenuItemProps, 'label' | 'icon' | 'shortcut' | 'tone'>) =>
    run ? <MenuItem {...props} onClick={() => run(props.label)} /> : <MenuRow {...props} />
  const wallpaper = zh ? '添加到壁纸' : 'Add to wallpaper'
  return (
    <>
      {command({ label: zh ? '查看原图' : 'View original', icon: <ImageIcon />, shortcut: 'Enter' })}
      {command({ label: zh ? '下载' : 'Download', icon: <DownloadSimpleIcon /> })}
      {command({ label: zh ? '复制来源链接' : 'Copy source link', icon: <LinkSimpleIcon /> })}
      <MenuSeparator />
      {run ? (
        <Submenu label={wallpaper} icon={<MonitorIcon />} className={className}>
          {(zh ? ['桌面壁纸', '移动设备', '工作环境'] : ['Desktop', 'Mobile', 'Work']).map(label => (
            <MenuItem key={label} label={label} onClick={() => run(wallpaper + ' / ' + label)} />
          ))}
        </Submenu>
      ) : (
        <MenuRow label={wallpaper} icon={<MonitorIcon />} branch />
      )}
      {command({ label: zh ? '重命名' : 'Rename', icon: <PencilSimpleIcon />, shortcut: 'F2' })}
      {command({ label: zh ? '移动到' : 'Move to', icon: <ArrowBendUpRightIcon /> })}
      {command({ label: zh ? '管理标签' : 'Manage tags', icon: <TagIcon /> })}
      <MenuSeparator />
      {command({ label: zh ? '删除' : 'Delete', icon: <TrashIcon />, shortcut: 'Delete', tone: 'danger' })}
    </>
  )
}

function useViewOptions({ zh, run }: Demo, shared = false) {
  const [order, setOrder] = useState('0')
  const [visible, setVisible] = useState([true, false, false])
  const sortLabels = zh
    ? ['最近添加', '最早添加', '文件名称', '文件大小']
    : ['Recently added', 'Oldest first', 'File name', 'File size']
  const displayLabels = zh
    ? ['显示文件名', '显示图片尺寸', '显示文件大小']
    : ['Show file names', 'Show dimensions', 'Show file sizes']
  return {
    sort: (
      <MenuRadioGroup
        {...(shared ? { value: order } : { defaultValue: '0' })}
        onValueChange={value => {
          if (shared) setOrder(value)
          run(sortLabels[Number(value)])
        }}
      >
        <MenuLabel>{zh ? '排序方式' : 'Sort by'}</MenuLabel>
        {sortLabels.map((label, i) => (
          <MenuRadioItem key={i} label={label} value={String(i)} />
        ))}
      </MenuRadioGroup>
    ),
    display: (
      <MenuGroup>
        <MenuLabel>{zh ? '显示选项' : 'Display options'}</MenuLabel>
        {displayLabels.map((label, i) => (
          <MenuCheckboxItem
            key={i}
            label={label}
            {...(shared ? { checked: visible[i] } : { defaultChecked: i === 0 })}
            onCheckedChange={checked => {
              if (shared) setVisible(prev => prev.map((v, index) => (index === i ? checked : v)))
              run(label + ' · ' + (checked ? (zh ? '开' : 'On') : zh ? '关' : 'Off'))
            }}
          />
        ))}
      </MenuGroup>
    ),
  }
}

function FolderActions({ zh, run }: Demo) {
  const open = zh ? '打开' : 'Open',
    rename = zh ? '重命名' : 'Rename',
    create = zh ? '新建子文件夹' : 'New subfolder',
    move = zh ? '移动到' : 'Move to',
    remove = zh ? '删除' : 'Delete'
  return (
    <>
      <MenuItem label={open} icon={<FolderOpenIcon />} onClick={() => run(open)} />
      <MenuItem label={rename} icon={<PencilSimpleIcon />} shortcut="F2" onClick={() => run(rename)} />
      <MenuItem label={create} icon={<FolderPlusIcon />} onClick={() => run(create)} />
      <MenuItem label={move} icon={<ArrowBendUpRightIcon />} onClick={() => run(move)} />
      <MenuSeparator />
      <MenuItem
        label={remove}
        icon={<TrashIcon />}
        tone="danger"
        shortcut="Delete"
        onClick={() => run(remove)}
      />
    </>
  )
}

function CommonMenus({ zh, run }: Demo) {
  const [open, setOpen] = useState(false)
  const file = zh ? '文件操作' : 'File actions'
  const more = zh ? '更多操作' : 'More actions'
  const recent = zh ? '最近访问' : 'Recent folders'
  const options = zh ? '排序与显示' : 'Sort and display'
  const { sort, display } = useViewOptions({ zh, run })
  const upload = zh ? '上传图片' : 'Upload images'
  const create = zh ? '新建文件夹' : 'New folder'
  return (
    <>
      <h2>{zh ? '常用操作' : 'Commands'}</h2>
      <ActionRow>
        <Menu
          label={file}
          open={open}
          onOpenChange={setOpen}
          trigger={<Button trailingIcon={<CaretDownIcon />}>{file}</Button>}
        >
          <MenuGroup>
            <MenuLabel>{zh ? '图片管理' : 'Manage images'}</MenuLabel>
            <MenuItem label={upload} icon={<UploadSimpleIcon />} onClick={() => run(upload)} />
            <MenuItem label={create} onClick={() => run(create)} />
            <MenuItem label={zh ? '粘贴图片' : 'Paste image'} disabled shortcut="Ctrl V" />
          </MenuGroup>
          <MenuSeparator />
          <MenuItem
            label={zh ? '删除' : 'Delete'}
            icon={<TrashIcon />}
            tone="danger"
            onClick={() => run(zh ? '删除' : 'Delete')}
          />
        </Menu>
        <Menu
          label={recent}
          trigger={
            <Button variant="ghost" trailingIcon={<CaretDownIcon />}>
              {recent}
            </Button>
          }
        >
          {[
            zh
              ? '沿岸山林与野生动物观察记录 · Pacific Northwest wildlife archive 2026'
              : 'Pacific Northwest wildlife archive · Coast and mountains 2026',
            ...Array.from({ length: 24 }, (_, i) => (zh ? '影像归档' : 'Photography') + ' / ' + (2026 - i)),
          ].map(label => (
            <MenuItem key={label} label={label} onClick={() => run(label)} />
          ))}
        </Menu>
        <Menu
          label={more}
          trigger={
            <IconButton aria-label={more}>
              <DotsThreeIcon />
            </IconButton>
          }
        >
          <ImageActions zh={zh} run={run} />
        </Menu>
      </ActionRow>
      <h2>{zh ? '选项与子菜单' : 'Options and submenus'}</h2>
      <div className={layout.inline}>
        <Menu
          label={options}
          keepMounted
          trigger={
            <Button icon={<ArrowsDownUpIcon />} trailingIcon={<CaretDownIcon />}>
              {options}
            </Button>
          }
        >
          {sort}
          <MenuSeparator />
          {display}
        </Menu>
        <Menu
          align="end"
          label={zh ? '图片操作' : 'Image actions'}
          trigger={<Button trailingIcon={<CaretDownIcon />}>{zh ? '图片操作' : 'Image actions'}</Button>}
        >
          <ImageActions zh={zh} run={run} />
        </Menu>
      </div>
    </>
  )
}

export function MenuSamples({ zh }: Sample) {
  const { feedback, run } = useFeedback(zh)
  return (
    <article className={layout.page}>
      <div className={layout.inline}>
        <h1>Menu</h1>
        {feedback}
      </div>
      <div className={styles.compare}>
        {['A · Compact', 'B · Relaxed'].map((title, i) => {
          const className = i ? styles.relaxed : undefined
          return (
            <section key={title}>
              <h2>{title}</h2>
              <MenuPanel aria-hidden="true" inert className={className}>
                <ImageActions zh={zh} />
              </MenuPanel>
              <Menu
                label={title}
                className={className}
                trigger={
                  <Button size="sm" trailingIcon={<CaretDownIcon />}>
                    {(zh ? '打开菜单 ' : 'Open menu ') + (i ? 'B' : 'A')}
                  </Button>
                }
              >
                <ImageActions zh={zh} run={run} className={className} />
              </Menu>
            </section>
          )
        })}
      </div>
      <CommonMenus zh={zh} run={run} />
    </article>
  )
}

function Target({ label, trigger, children }: { label: string; trigger: ReactElement; children: ReactNode }) {
  return (
    <div className={styles.target}>
      <ContextMenu label={label} trigger={trigger}>
        {children}
      </ContextMenu>
      <Menu
        label={label}
        align="end"
        trigger={
          <IconButton className={styles.more} variant="secondary" aria-label={label}>
            <DotsThreeIcon />
          </IconButton>
        }
      >
        {children}
      </Menu>
    </div>
  )
}

export function ContextMenuSamples({ zh }: Sample) {
  const { run, feedback } = useFeedback(zh)
  const image = zh ? '图片操作' : 'Image actions'
  const folder = zh ? '文件夹操作' : 'Folder actions'
  const blank = zh ? '空白区域操作' : 'Background actions'
  const { sort, display } = useViewOptions({ zh, run }, true)
  const upload = zh ? '上传图片' : 'Upload images'
  const create = zh ? '新建文件夹' : 'New folder'
  return (
    <article className={layout.page}>
      <div className={layout.inline}>
        <h1>ContextMenu</h1>
        {feedback}
      </div>
      <p className={layout.meta}>
        {zh
          ? '在下方区域右键单击，或聚焦后按 Shift + F10。触屏可点更多按钮。'
          : 'Right-click a target or focus it and press Shift + F10. On touch, use the more button.'}
      </p>
      <div className={styles.targets}>
        <Target
          label={image}
          trigger={
            <div role="group" aria-label={zh ? '图片' : 'Image'} className={styles.photo}>
              <img alt={zh ? '草丛中的赤狐' : 'Red fox on the tundra'} src={fox} />
              <strong>Red fox · 2026</strong>
            </div>
          }
        >
          <ImageActions zh={zh} run={run} />
        </Target>
        <Target
          label={folder}
          trigger={
            <div
              role="group"
              aria-label={zh ? '文件夹' : 'Folder'}
              data-surface="subtle"
              className={styles.folder}
            >
              <FolderSimpleIcon aria-hidden="true" />
              <strong>{zh ? '摄影作品' : 'Photography'}</strong>
              <span className={layout.meta}>{zh ? '28 张图片' : '28 images'}</span>
              <TextField
                hideLabel
                label={zh ? '文件夹备注' : 'Folder note'}
                placeholder={zh ? '本地备注' : 'Local note'}
              />
            </div>
          }
        >
          <FolderActions zh={zh} run={run} />
        </Target>
      </div>
      <h2>{zh ? '图库空白区域' : 'Gallery background'}</h2>
      <Target
        label={blank}
        trigger={
          <div
            className={styles.blank}
            role="group"
            aria-label={zh ? '空白区域' : 'Background'}
            data-surface="surface"
          />
        }
      >
        <MenuItem label={upload} icon={<UploadSimpleIcon />} onClick={() => run(upload)} />
        <MenuItem label={create} icon={<FolderPlusIcon />} onClick={() => run(create)} />
        <MenuSeparator />
        <Submenu label={zh ? '排序方式' : 'Sort by'} icon={<ArrowsDownUpIcon />}>
          {sort}
        </Submenu>
        <Submenu label={zh ? '显示选项' : 'Display options'} icon={<EyeIcon />}>
          {display}
        </Submenu>
      </Target>
    </article>
  )
}
