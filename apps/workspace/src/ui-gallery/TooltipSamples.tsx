import { useState } from 'react'
import { UploadSimpleIcon } from '@phosphor-icons/react/dist/csr/UploadSimple'
import { FolderPlusIcon } from '@phosphor-icons/react/dist/csr/FolderPlus'
import { TagIcon } from '@phosphor-icons/react/dist/csr/Tag'
import { DotsThreeIcon } from '@phosphor-icons/react/dist/csr/DotsThree'
import { MagnifyingGlassIcon } from '@phosphor-icons/react/dist/csr/MagnifyingGlass'
import { Button, IconButton } from '../ui/actions/Actions'
import { ButtonGroup } from '../ui/actions/ButtonGroup'
import { ActionRow } from '../ui/actions/ActionRow'
import { Tooltip, TooltipProvider, TooltipSurface } from '../ui/floating/Tooltip'
import layout from './Containers.module.scss'
import styles from './FloatingSamples.module.scss'

export function TooltipSamples({ zh }: { zh: boolean }) {
  const [action, setAction] = useState({ index: -1, count: 0 })
  const tools = zh
    ? ['上传图片', '新建文件夹', '管理标签', '更多操作']
    : ['Upload images', 'New folder', 'Manage tags', 'More actions']
  const search = zh ? '搜索图片' : 'Search images'
  const shortcuts = [
    [search, 'Ctrl K'],
    [zh ? '全选' : 'Select all', 'Ctrl A'],
    [zh ? '关闭' : 'Close', 'Esc'],
  ]
  const directions = ['left', 'top', 'bottom', 'right'] as const
  return (
    <article className={layout.page}>
      <h1>Tooltip</h1>
      <h2>{zh ? '连续操作' : 'Toolbar'}</h2>
      <div className={styles.toolbar}>
        <TooltipProvider>
          <ActionRow role="group" aria-label={zh ? '图片操作' : 'Image actions'}>
            {[UploadSimpleIcon, FolderPlusIcon, TagIcon, DotsThreeIcon].map((Icon, i) => (
              <Tooltip key={i} label={tools[i]}>
                <IconButton
                  aria-label={tools[i]}
                  onClick={() => setAction(prev => ({ index: i, count: prev.count + 1 }))}
                >
                  <Icon />
                </IconButton>
              </Tooltip>
            ))}
          </ActionRow>
        </TooltipProvider>
        <output className={layout.meta}>
          {action.count
            ? tools[action.index] + ' · ' + action.count
            : zh
              ? '悬停或按 Tab，按 Esc 关闭'
              : 'Hover or Tab, Esc to dismiss'}
        </output>
      </div>
      <div className={styles.compare}>
        {['A · Inverse', 'B · Dark Neutral'].map((title, i) => {
          const tone = i ? styles.darkNeutral : undefined
          return (
            <section key={title}>
              <h2>{title}</h2>
              <div className={styles.swatch}>
                <TooltipSurface className={tone} label={tools[1]} aria-hidden="true" />
                <TooltipSurface className={tone} label={search} shortcut="Ctrl K" aria-hidden="true" />
              </div>
              <Tooltip className={tone} label={search} shortcut="Ctrl K" side="bottom">
                <Button size="sm" icon={<MagnifyingGlassIcon />}>
                  {search}
                </Button>
              </Tooltip>
            </section>
          )
        })}
      </div>
      <h2>{zh ? '快捷键' : 'Shortcuts'}</h2>
      <TooltipProvider>
        <ActionRow className={styles.toolbar}>
          {shortcuts.map(([label, shortcut]) => (
            <Tooltip key={shortcut} label={label} shortcut={shortcut}>
              <Button>{label}</Button>
            </Tooltip>
          ))}
        </ActionRow>
      </TooltipProvider>
      <h2>{zh ? '方向' : 'Placement'}</h2>
      <TooltipProvider>
        <ButtonGroup className={styles.placement} aria-label={zh ? '提示方向' : 'Tooltip placement'}>
          {directions.map((side, i) => (
            <Tooltip key={side} side={side} label={tools[i]}>
              <Button>{zh ? ['左', '上', '下', '右'][i] : ['Left', 'Top', 'Bottom', 'Right'][i]}</Button>
            </Tooltip>
          ))}
        </ButtonGroup>
      </TooltipProvider>
      <h2>{zh ? '多行说明' : 'Long description'}</h2>
      <ActionRow>
        <Tooltip
          side="bottom"
          label={
            (zh ? '保留完整路径和原始文件名' : 'Keep the full path and original filename') +
            '\nPictures/Coast/2026/AtlanticCoastlineAtSunrise_3840x2160.webp'
          }
        >
          <Button>{zh ? '查看路径' : 'Show path'}</Button>
        </Tooltip>
        <Tooltip label={zh ? '暂不可用' : 'Unavailable'}>
          <Button disabled>{zh ? '导出' : 'Export'}</Button>
        </Tooltip>
      </ActionRow>
    </article>
  )
}
