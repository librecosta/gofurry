import { useState } from 'react'
import { Menu } from '@base-ui/react/menu'
import { PlusIcon } from '@phosphor-icons/react/dist/csr/Plus'
import { MinusIcon } from '@phosphor-icons/react/dist/csr/Minus'
import { ArrowLeftIcon } from '@phosphor-icons/react/dist/csr/ArrowLeft'
import { ArrowRightIcon } from '@phosphor-icons/react/dist/csr/ArrowRight'
import { ArrowCounterClockwiseIcon } from '@phosphor-icons/react/dist/csr/ArrowCounterClockwise'
import { ArrowClockwiseIcon } from '@phosphor-icons/react/dist/csr/ArrowClockwise'
import { UploadSimpleIcon } from '@phosphor-icons/react/dist/csr/UploadSimple'
import { DownloadSimpleIcon } from '@phosphor-icons/react/dist/csr/DownloadSimple'
import { DotsThreeIcon } from '@phosphor-icons/react/dist/csr/DotsThree'
import { FunnelSimpleIcon } from '@phosphor-icons/react/dist/csr/FunnelSimple'
import { GearIcon } from '@phosphor-icons/react/dist/csr/Gear'
import { useTokens } from '../Tokens'
import { Button, IconButton } from '../../ui/actions/Actions'
import { ButtonGroup, type ButtonGroupProps } from '../../ui/actions/ButtonGroup'
import { SplitButton, type SplitButtonProps } from '../../ui/actions/SplitButton'
import { ActionRow } from '../../ui/actions/ActionRow'
import { Tooltip } from '../../ui/components/Tooltip'
import { photos } from '../previews/photos'
import styles from './Groups.module.scss'

export const variants = ['primary', 'secondary', 'outline'] as const
export type Demo = { zh: boolean; run: (action: string) => void }

export function Zoom({ zh, run, ...props }: Demo & Pick<ButtonGroupProps, 'size' | 'variant' | 'disabled'>) {
  const minus = zh ? '缩小' : 'Zoom out'
  const plus = zh ? '放大' : 'Zoom in'
  return (
    <ButtonGroup aria-label={zh ? '图片缩放' : 'Image zoom'} {...props}>
      <Tooltip label={minus}>
        <IconButton aria-label={minus} onClick={() => run(minus)}>
          <MinusIcon />
        </IconButton>
      </Tooltip>
      <Tooltip label={plus}>
        <IconButton aria-label={plus} onClick={() => run(plus)}>
          <PlusIcon />
        </IconButton>
      </Tooltip>
    </ButtonGroup>
  )
}

export function Browse({ zh, run, size, variant }: Demo & Pick<ButtonGroupProps, 'size' | 'variant'>) {
  const prev = zh ? '上一张' : 'Previous',
    next = zh ? '下一张' : 'Next'
  return (
    <ButtonGroup variant={variant} size={size} aria-label={zh ? '图片浏览' : 'Image browsing'}>
      <Button icon={<ArrowLeftIcon />} onClick={() => run(prev)}>
        {prev}
      </Button>
      <Button trailingIcon={<ArrowRightIcon />} onClick={() => run(next)}>
        {next}
      </Button>
    </ButtonGroup>
  )
}

export function Transfer({
  zh,
  run,
  download,
  ...props
}: Demo &
  Pick<SplitButtonProps, 'variant' | 'size' | 'primaryDisabled' | 'disabled' | 'loading'> & {
    download?: boolean
  }) {
  const label = download ? (zh ? '下载原图' : 'Download original') : zh ? '上传图片' : 'Upload images'
  const menuLabel = download
    ? zh
      ? '更多下载方式'
      : 'More download options'
    : zh
      ? '更多上传方式'
      : 'More upload options'
  const items = download
    ? zh
      ? ['下载原图', '下载预览图', '其他尺寸']
      : ['Download original', 'Download preview', 'Other sizes']
    : zh
      ? ['从设备选择', '从剪贴板添加', '从其他来源导入']
      : ['Choose from device', 'Add from clipboard', 'Import from another source']
  return (
    <SplitButton
      {...props}
      icon={download ? <DownloadSimpleIcon /> : <UploadSimpleIcon />}
      menuLabel={menuLabel}
      onClick={() => run(label)}
      menu={items.map(name => (
        <Menu.Item key={name} onClick={() => run(name)}>
          {name}
        </Menu.Item>
      ))}
    >
      {label}
    </SplitButton>
  )
}

function Tools({ zh, run }: Demo) {
  const more = zh ? '更多' : 'More',
    filter = zh ? '筛选' : 'Filter',
    tag = zh ? '管理标签' : 'Manage tags'
  return (
    <ActionRow>
      <Button variant="outline" icon={<FunnelSimpleIcon />} onClick={() => run(filter)}>
        {filter}
      </Button>
      <Button onClick={() => run(tag)}>{tag}</Button>
      <Zoom zh={zh} run={run} />
      <Transfer zh={zh} run={run} variant="primary" />
      <IconButton aria-label={more} onClick={() => run(more)}>
        <DotsThreeIcon />
      </IconButton>
    </ActionRow>
  )
}

function Confirm({ zh, run }: Demo) {
  const cancel = zh ? '取消' : 'Cancel',
    ok = zh ? '确认' : 'Confirm'
  return (
    <ActionRow>
      <Button variant="ghost" onClick={() => run(cancel)}>
        {cancel}
      </Button>
      <Button variant="primary" onClick={() => run(ok)}>
        {ok}
      </Button>
    </ActionRow>
  )
}

export function Rows({ zh, run }: Demo) {
  const settings = zh ? '设置' : 'Settings',
    more = zh ? '更多' : 'More'
  return (
    <>
      <h2>{zh ? '独立边界' : 'Independent actions'}</h2>
      <div className={styles.stack}>
        <ActionRow>
          {(zh ? ['导出原图', '导出预览图'] : ['Export originals', 'Export previews']).map(name => (
            <Button key={name} onClick={() => run(name)}>
              {name}
            </Button>
          ))}
        </ActionRow>
        <Confirm zh={zh} run={run} />
        <ActionRow>
          {(zh ? ['筛选', '排序', '管理标签'] : ['Filter', 'Sort', 'Manage tags']).map((name, i) => (
            <Button
              key={name}
              variant={(['outline', 'secondary', 'ghost'] as const)[i]}
              onClick={() => run(name)}
            >
              {name}
            </Button>
          ))}
        </ActionRow>
        <ActionRow>
          <IconButton aria-label={settings} onClick={() => run(settings)}>
            <GearIcon />
          </IconButton>
          <IconButton aria-label={zh ? '上传' : 'Upload'} onClick={() => run(zh ? '上传' : 'Upload')}>
            <UploadSimpleIcon />
          </IconButton>
          <IconButton aria-label={more} onClick={() => run(more)}>
            <DotsThreeIcon />
          </IconButton>
        </ActionRow>
      </div>
      <h2>{zh ? '混合操作' : 'Mixed actions'}</h2>
      <Tools zh={zh} run={run} />
      <h2>{zh ? '窄屏换行' : 'Wrapping at narrow widths'}</h2>
      <div className={styles.narrow}>
        <Tools zh={zh} run={run} />
      </div>
      <h2>{zh ? '不同长度的操作' : 'Mixed-length labels'}</h2>
      <ActionRow>
        <Button onClick={() => run('RAW')}>查看 RAW 原片</Button>
        <Browse zh={zh} run={run} variant="secondary" />
        <Button variant="outline" onClick={() => run('Hokkaido')}>
          Open Hokkaido travel photography collection
        </Button>
      </ActionRow>
    </>
  )
}
export function GroupSurfaces(props: Demo) {
  const token = useTokens()
  return (
    <div className={styles.bands} data-action-surface="surface">
      {(['canvas', 'surface', 'elevated'] as const).map(surface => (
        <section key={surface} data-action-surface={surface}>
          <header>
            <h3>{surface}</h3>
            <code>{token(surface).toUpperCase()}</code>
          </header>
          <div className={styles.comparison}>
            <ActionRow>
              <Zoom {...props} />
              <Browse {...props} />
              <Zoom {...props} variant="secondary" />
              <Browse {...props} variant="secondary" />
            </ActionRow>
            <ActionRow>
              {variants.map(variant => (
                <Transfer key={variant} {...props} variant={variant} />
              ))}
            </ActionRow>
          </div>
        </section>
      ))}
    </div>
  )
}

export function Patterns({ zh, run }: Demo) {
  const [photo, setPhoto] = useState(0)
  const [angle, rotate] = useState(0)
  const [zoom, scale] = useState(100)
  const preview = photos[photo]
  function change(next: number) {
    setPhoto(next)
    rotate(0)
    scale(100)
    run(photos[next].name)
  }
  const prev = zh ? '上一张' : 'Previous',
    next = zh ? '下一张' : 'Next'
  return (
    <>
      <div className={styles.picture}>
        <img
          src={preview.src}
          alt={preview.name}
          style={{ height: zoom + '%', transform: 'rotate(' + angle + 'deg)' }}
        />
      </div>
      <div className={styles.pictureActions}>
        <ButtonGroup aria-label={zh ? '图片浏览' : 'Image browsing'}>
          <Button disabled={photo === 0} onClick={() => change(photo - 1)} icon={<ArrowLeftIcon />}>
            {prev}
          </Button>
          <Button disabled={photo === 2} onClick={() => change(photo + 1)} trailingIcon={<ArrowRightIcon />}>
            {next}
          </Button>
        </ButtonGroup>
        <ActionRow>
          <ButtonGroup aria-label={zh ? '图片缩放' : 'Image zoom'} variant="secondary">
            <IconButton
              disabled={zoom <= 50}
              aria-label={zh ? '缩小' : 'Zoom out'}
              onClick={() => scale(zoom - 25)}
            >
              <MinusIcon />
            </IconButton>
            <Button aria-label={zh ? '恢复原始尺寸' : 'Actual size'} onClick={() => scale(100)}>
              100%
            </Button>
            <IconButton
              disabled={zoom >= 200}
              aria-label={zh ? '放大' : 'Zoom in'}
              onClick={() => scale(zoom + 25)}
            >
              <PlusIcon />
            </IconButton>
          </ButtonGroup>
          <ButtonGroup aria-label={zh ? '旋转' : 'Rotate'}>
            <IconButton aria-label={zh ? '向左旋转' : 'Rotate left'} onClick={() => rotate(angle - 90)}>
              <ArrowCounterClockwiseIcon />
            </IconButton>
            <IconButton aria-label={zh ? '向右旋转' : 'Rotate right'} onClick={() => rotate(angle + 90)}>
              <ArrowClockwiseIcon />
            </IconButton>
          </ButtonGroup>
        </ActionRow>
        <output>
          {photo + 1} / 3　{zoom}%　{angle % 360}°
        </output>
      </div>
      <div className={styles.cards}>
        <section className={styles.outlined}>
          <h3>{zh ? '旅行摄影' : 'Travel photography'}</h3>
          <ActionRow>
            <Zoom zh={zh} run={run} />
            <Transfer zh={zh} run={run} variant="primary" />
          </ActionRow>
        </section>
        <section data-action-surface="surface">
          <h3>{zh ? '原图与预览图' : 'Originals and previews'}</h3>
          <ActionRow>
            <Transfer zh={zh} run={run} download />
            <Button variant="ghost" onClick={() => run('2,048 × 1,536')}>
              {zh ? '详情' : 'Details'}
            </Button>
          </ActionRow>
        </section>
      </div>
      <h2>{zh ? '弹窗操作' : 'Dialog actions'}</h2>
      <div className={styles.footer} data-action-surface="elevated">
        <Confirm zh={zh} run={run} />
      </div>
      <h2>{zh ? '窄屏操作' : 'Narrow actions'}</h2>
      <div className={styles.narrow}>
        <Tools zh={zh} run={run} />
      </div>
    </>
  )
}
