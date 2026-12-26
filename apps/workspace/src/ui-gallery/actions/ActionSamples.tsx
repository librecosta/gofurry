import { useState } from 'react'
import { PlusIcon } from '@phosphor-icons/react/dist/csr/Plus'
import { FolderIcon } from '@phosphor-icons/react/dist/csr/Folder'
import { UploadSimpleIcon } from '@phosphor-icons/react/dist/csr/UploadSimple'
import { MagnifyingGlassIcon } from '@phosphor-icons/react/dist/csr/MagnifyingGlass'
import { FunnelSimpleIcon } from '@phosphor-icons/react/dist/csr/FunnelSimple'
import { PencilSimpleIcon } from '@phosphor-icons/react/dist/csr/PencilSimple'
import { TrashIcon } from '@phosphor-icons/react/dist/csr/Trash'
import { DotsThreeIcon } from '@phosphor-icons/react/dist/csr/DotsThree'
import { XIcon } from '@phosphor-icons/react/dist/csr/X'
import { ArrowRightIcon } from '@phosphor-icons/react/dist/csr/ArrowRight'
import { GearIcon } from '@phosphor-icons/react/dist/csr/Gear'
import { CaretDownIcon } from '@phosphor-icons/react/dist/csr/CaretDown'
import { Button, IconButton } from '../../ui/actions/Actions'
import { Tooltip } from '../../ui/components/Tooltip'
import { GroupSamples } from './GroupSamples'
import { ActionPatterns, LiveActions } from './Examples'
import { Matrix, Surfaces, variants } from './Matrix'
import styles from './Samples.module.scss'

const sizes = ['sm', 'md', 'lg', 'xl'] as const
const iconSizes = ['xs', ...sizes] as const
const icons = [
  [PlusIcon, 'Add', '添加'],
  [FolderIcon, 'Folder', '文件夹'],
  [UploadSimpleIcon, 'Upload', '上传'],
  [MagnifyingGlassIcon, 'Search', '搜索'],
  [FunnelSimpleIcon, 'Filter', '筛选'],
  [PencilSimpleIcon, 'Rename', '重命名'],
  [TrashIcon, 'Delete', '删除'],
  [DotsThreeIcon, 'More', '更多'],
  [XIcon, 'Close', '关闭'],
  [ArrowRightIcon, 'Next', '下一项'],
  [GearIcon, 'Settings', '设置'],
] as const

function Buttons({ zh }: { zh: boolean }) {
  const [busy, setBusy] = useState(false)
  return (
    <>
      <h1>Button</h1>
      <p>
        {zh
          ? '默认使用 Secondary，Outline 与它同级。每个操作区只强调一个主要动作。'
          : 'Secondary is the default. Outline carries the same weight. Reserve Primary for one main action.'}
      </p>
      <h2>{zh ? '样式与语义' : 'Variants and tones'}</h2>
      <div className={styles.columns}>
        <div>{zh ? '语义' : 'Tone'}</div>
        {variants.map(v => (
          <div key={v}>{v}</div>
        ))}
        {(['neutral', 'danger'] as const).map(tone => (
          <div key={tone} className={styles.line}>
            <span>{tone}</span>
            {variants.map(variant => (
              <Button key={variant} variant={variant} tone={tone}>
                {tone === 'neutral' ? (zh ? '保存更改' : 'Save changes') : zh ? '删除图片' : 'Delete image'}
              </Button>
            ))}
          </div>
        ))}
      </div>
      <div className={styles.heading}>
        <h2>{zh ? '尺寸与图标位置' : 'Sizes and icon placement'}</h2>
        <Button aria-pressed={busy} variant="outline" onClick={() => setBusy(!busy)}>
          {zh ? '切换加载状态' : 'Toggle loading'}
        </Button>
      </div>
      <div className={styles.sizes} data-sizes="">
        {sizes.map((size, i) => (
          <div key={size} data-row={size}>
            <code>
              {size.toUpperCase()} · {[28, 32, 36, 40][i]} px
            </code>
            <Button size={size} loading={busy}>
              {zh ? '保存' : 'Save'}
            </Button>
            <Button size={size} icon={<UploadSimpleIcon />} loading={busy}>
              {zh ? '上传图片' : 'Upload images'}
            </Button>
            <Button size={size} trailingIcon={<CaretDownIcon />} loading={busy}>
              {zh ? '移动到' : 'Move to'}
            </Button>
            <Button size={size} icon={<FolderIcon />} trailingIcon={<CaretDownIcon />} loading={busy}>
              {zh ? '选择目录' : 'Choose folder'}
            </Button>
          </div>
        ))}
      </div>
      <h2>{zh ? '内容适配' : 'Content fit'}</h2>
      <div className={styles.row}>
        <Button variant="primary">{zh ? '上传（12）' : 'Upload (12)'}</Button>
        <Button icon={<PlusIcon />}>{zh ? '新建文件夹' : 'New folder'}</Button>
        <Button variant="outline">2026 冬季旅行 · Hokkaido</Button>
        <Button variant="ghost">{zh ? '取消' : 'Cancel'}</Button>
        <Button variant="primary" tone="danger">
          {zh ? '永久删除' : 'Delete permanently'}
        </Button>
      </div>
      <div className={styles.long}>
        <Button icon={<FolderIcon />}>
          {zh ? '移动到自然风景与旅行摄影资料库' : 'Move to nature and travel photography'} / Character
          References
        </Button>
      </div>
    </>
  )
}

function IconButtons({ zh }: { zh: boolean }) {
  const [selected, toggle] = useState(true)
  const [busy, setBusy] = useState(false)
  return (
    <>
      <h1>IconButton</h1>
      <p>
        {zh
          ? '图标采用 Phosphor Regular。悬停或使用 Tab 查看操作名称。'
          : 'Phosphor Regular icons. Hover or use Tab to inspect accessible names.'}
      </p>
      <div className={styles.heading}>
        <h2>{zh ? '图标与命中范围' : 'Icons and targets'}</h2>
        <Button variant="outline" aria-pressed={busy} onClick={() => setBusy(!busy)}>
          {zh ? '切换加载状态' : 'Toggle loading'}
        </Button>
      </div>
      <div className={styles.sizes} data-sizes="">
        {iconSizes.map((size, i) => (
          <div key={size} data-row={size}>
            <code>
              {size.toUpperCase()} · {[24, 28, 32, 36, 40][i]} px
            </code>
            <div className={styles.icons}>
              {icons.map(([Icon, en, cn]) => (
                <Tooltip key={en} label={zh ? cn : en}>
                  <IconButton size={size} aria-label={zh ? cn : en} loading={busy}>
                    <Icon />
                  </IconButton>
                </Tooltip>
              ))}
            </div>
          </div>
        ))}
      </div>
      <h2>{zh ? '样式与语义' : 'Variants and tones'}</h2>
      <div className={styles.columns}>
        <div>{zh ? '语义' : 'Tone'}</div>
        {variants.map(v => (
          <div key={v}>{v}</div>
        ))}
        {(['neutral', 'danger'] as const).map(tone => (
          <div key={tone} className={styles.line}>
            <span>{tone}</span>
            {variants.map(variant => (
              <IconButton
                key={variant}
                variant={variant}
                tone={tone}
                aria-label={
                  tone === 'danger' ? (zh ? '移除图片' : 'Remove image') : zh ? '添加图片' : 'Add image'
                }
              >
                {tone === 'danger' ? <TrashIcon /> : <PlusIcon />}
              </IconButton>
            ))}
          </div>
        ))}
      </div>
      <h2>{zh ? '切换与反馈' : 'Toggle and feedback'}</h2>
      <div className={styles.row}>
        <IconButton
          aria-label={zh ? '筛选' : 'Filter'}
          aria-pressed={selected}
          onClick={() => toggle(!selected)}
        >
          <FunnelSimpleIcon />
        </IconButton>
        <IconButton aria-label={zh ? '上传' : 'Upload'} variant="secondary" loading>
          <UploadSimpleIcon />
        </IconButton>
        <IconButton aria-label={zh ? '移除' : 'Remove'} variant="outline" tone="danger" disabled>
          <TrashIcon />
        </IconButton>
        <span>{zh ? '点击筛选图标切换选中状态。' : 'Click Filter to toggle its selected state.'}</span>
      </div>
    </>
  )
}

export function ActionSamples({ page, zh }: { page: string; zh: boolean }) {
  return (
    <article className={styles.page}>
      {page === 'button' ? (
        <Buttons zh={zh} />
      ) : page === 'icon-button' ? (
        <IconButtons zh={zh} />
      ) : page === 'surfaces' ? (
        <Surfaces zh={zh} />
      ) : page === 'states' ? (
        <>
          <h1>{zh ? '交互状态' : 'Interaction states'}</h1>
          <LiveActions zh={zh} />
          <h2>{zh ? '状态对照' : 'State reference'}</h2>
          <Matrix zh={zh} />
        </>
      ) : page === 'action-patterns' ? (
        <ActionPatterns zh={zh} />
      ) : (
        <GroupSamples page={page} zh={zh} />
      )}
    </article>
  )
}
