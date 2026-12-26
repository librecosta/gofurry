import { Fragment, useState } from 'react'
import { Menu } from '@base-ui/react/menu'
import { CheckIcon } from '@phosphor-icons/react/dist/csr/Check'
import { PlusIcon } from '@phosphor-icons/react/dist/csr/Plus'
import { MinusIcon } from '@phosphor-icons/react/dist/csr/Minus'
import { ArrowCounterClockwiseIcon } from '@phosphor-icons/react/dist/csr/ArrowCounterClockwise'
import { Button, IconButton } from '../ui/actions/Actions'
import { ActionRow } from '../ui/actions/ActionRow'
import { ButtonGroup } from '../ui/actions/ButtonGroup'
import { SplitButton } from '../ui/actions/SplitButton'
import { Divider } from '../ui/components/Layout'
import { photos } from './previews/photos'
import styles from './Containers.module.scss'

const surfaces = ['canvas', 'shell', 'surface', 'field', 'elevated', 'subtle'] as const

function SurfaceRow({
  zh,
  surface,
  selected,
  toggle,
}: {
  zh: boolean
  surface: string
  selected: boolean
  toggle: () => void
}) {
  const [details, show] = useState(false)
  const [turns, rotate] = useState(0)
  return (
    <section aria-label={surface} data-surface={surface} className={styles.band}>
      <h2>{surface}</h2>
      <div className={styles.file}>
        <img src={photos[1].src} alt="" style={{ transform: 'rotate(' + turns * 90 + 'deg)' }} />
        <div>
          <strong>{zh ? '暮色' : 'Twilight'}.webp</strong>
          <div className={styles.meta}>{details ? '480 × 480 px · WebP' : '128 KB · 2026-12-26'}</div>
        </div>
      </div>
      <ActionRow>
        <Button onClick={() => show(!details)}>
          {details ? (zh ? '收起' : 'Less') : zh ? '详情' : 'Details'}
        </Button>
        <Button variant="ghost" onClick={() => rotate(n => n - 1)} icon={<ArrowCounterClockwiseIcon />}>
          {zh ? '旋转' : 'Rotate'}
        </Button>
        <Divider orientation="vertical" decorative />
        <IconButton aria-label={zh ? '选择图片' : 'Select image'} aria-pressed={selected} onClick={toggle}>
          {selected ? <CheckIcon /> : <PlusIcon />}
        </IconButton>
      </ActionRow>
    </section>
  )
}

export function SurfaceSamples({ zh }: { zh: boolean }) {
  const [selected, select] = useState<readonly string[]>([])
  const [zoom, setZoom] = useState(100)
  const [actual, setActual] = useState(false)
  function resize(value: number) {
    setZoom(value)
    setActual(true)
  }
  return (
    <article className={styles.page}>
      <div className={styles.inline}>
        <h1>Surface</h1>
        <ActionRow>
          <Button disabled={!selected.length} onClick={() => select([])}>
            {zh ? '取消选择' : 'Clear selection'}
          </Button>
          <Button
            variant="primary"
            disabled={selected.length === surfaces.length}
            onClick={() => select(surfaces)}
          >
            {zh ? '全选' : 'Select all'}
          </Button>
        </ActionRow>
      </div>
      <p className={styles.note}>
        {zh
          ? '同一份图片信息和操作随所在表面调整。点击加号查看选中状态。'
          : 'The same image and actions on six backgrounds. Use the plus to test selection.'}
      </p>
      <div data-surface="canvas">
        {surfaces.map(surface => (
          <Fragment key={surface}>
            {surface === 'elevated' && <Divider decorative subtle />}
            <SurfaceRow
              zh={zh}
              surface={surface}
              selected={selected.includes(surface)}
              toggle={() =>
                select(items =>
                  items.includes(surface) ? items.filter(item => item !== surface) : [...items, surface],
                )
              }
            />
          </Fragment>
        ))}
      </div>
      <h2>{zh ? '嵌套表面与菜单' : 'Nested surfaces and menu'}</h2>
      <div className={styles.nested} data-surface="elevated">
        <div className={styles.inline}>
          <strong>{zh ? '预览比例' : 'Preview size'}</strong>
          <SplitButton
            menuLabel={zh ? '更多比例' : 'More sizes'}
            onClick={() => resize(100)}
            menu={[50, 100, 150].map(value => (
              <Menu.Item key={value} onClick={() => resize(value)}>
                {value}%
              </Menu.Item>
            ))}
          >
            {zh ? '原始尺寸' : 'Actual size'}
          </SplitButton>
        </div>
        <Divider decorative />
        <div className={styles.inline} data-surface="subtle">
          <div className={styles.inline}>
            <div className={styles.sample}>
              <img src={photos[1].src} alt="" style={{ width: actual ? zoom + '%' : '75%' }} />
            </div>
            <output>{actual ? zoom + '%' : zh ? '适应窗口' : 'Fit to window'}</output>
          </div>
          <ActionRow>
            <Button
              variant="outline"
              onClick={() => {
                setZoom(100)
                setActual(false)
              }}
            >
              {zh ? '适应窗口' : 'Fit to window'}
            </Button>
            <ButtonGroup variant="secondary" aria-label={zh ? '缩放' : 'Zoom'}>
              <IconButton
                aria-label={zh ? '缩小' : 'Zoom out'}
                disabled={zoom <= 25}
                onClick={() => resize(zoom - 25)}
              >
                <MinusIcon />
              </IconButton>
              <IconButton
                aria-label={zh ? '放大' : 'Zoom in'}
                disabled={zoom >= 200}
                onClick={() => resize(zoom + 25)}
              >
                <PlusIcon />
              </IconButton>
            </ButtonGroup>
          </ActionRow>
        </div>
      </div>
    </article>
  )
}
