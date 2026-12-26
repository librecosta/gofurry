import { useState } from 'react'
import { Popover } from '@base-ui/react/popover'
import { HeartIcon } from '@phosphor-icons/react/dist/csr/Heart'
import { MinusIcon } from '@phosphor-icons/react/dist/csr/Minus'
import { PlusIcon } from '@phosphor-icons/react/dist/csr/Plus'
import { Button, IconButton } from '../ui/actions/Actions'
import { ActionRow } from '../ui/actions/ActionRow'
import { Card } from '../ui/components/Card'
import { ScrollArea } from '../ui/components/ScrollArea'
import { FloatingSurface, floatingPosition } from '../ui/floating/FloatingSurface'
import { photos } from './previews/photos'
import coast from './previews/images/coast.webp'
import layout from './Containers.module.scss'
import styles from './FloatingSamples.module.scss'

type Sample = { zh: boolean }

function ImageTools({ zh }: Sample) {
  const [zoom, setZoom] = useState(100)
  const [favorite, setFavorite] = useState(false)
  return (
    <FloatingSurface className={styles.tools}>
      <div className={layout.inline}>
        <strong>{zh ? '海岸线' : 'Coastline'}</strong>
        <span className={layout.meta}>3840 × 2160</span>
      </div>
      <div className={layout.inline}>
        <ActionRow>
          <IconButton
            aria-label={zh ? '缩小' : 'Zoom out'}
            size="sm"
            disabled={zoom <= 25}
            onClick={() => setZoom(zoom - 25)}
          >
            <MinusIcon />
          </IconButton>
          <output>{zoom}%</output>
          <IconButton
            aria-label={zh ? '放大' : 'Zoom in'}
            size="sm"
            disabled={zoom >= 400}
            onClick={() => setZoom(zoom + 25)}
          >
            <PlusIcon />
          </IconButton>
        </ActionRow>
        <IconButton
          aria-label={zh ? '收藏' : 'Favorite'}
          size="sm"
          aria-pressed={favorite}
          onClick={() => setFavorite(!favorite)}
        >
          <HeartIcon weight={favorite ? 'fill' : 'regular'} />
        </IconButton>
      </div>
    </FloatingSurface>
  )
}

function Anchor({ zh, name }: Sample & { name: string }) {
  const [expanded, setExpanded] = useState(false)
  return (
    <Popover.Root
      onOpenChangeComplete={open => {
        if (!open) setExpanded(false)
      }}
    >
      <Popover.Trigger render={<Button size="sm" aria-label={(zh ? '查看详情 ' : 'Details for ') + name} />}>
        {zh ? '查看详情' : 'Details'}
      </Popover.Trigger>
      <Popover.Portal data-workspace-design="">
        <Popover.Positioner {...floatingPosition} side="bottom" align="end">
          <Popover.Popup render={<FloatingSurface className={styles.popup} />}>
            <Popover.Title>{name}</Popover.Title>
            <Button size="sm" variant="ghost" aria-expanded={expanded} onClick={() => setExpanded(!expanded)}>
              {expanded ? (zh ? '收起' : 'Collapse') : zh ? '全部图片' : 'All images'}
            </Button>
            {expanded ? (
              <ScrollArea label={zh ? '全部图片' : 'All images'} className={styles.files}>
                {photos.map(photo => (
                  <div key={photo.name} className={styles.file}>
                    <img src={photo.src} alt="" />
                    {photo.name}
                  </div>
                ))}
              </ScrollArea>
            ) : (
              <Popover.Description>
                {zh ? '同组图片' : 'Images in this set'} · {photos.length}
              </Popover.Description>
            )}
          </Popover.Popup>
        </Popover.Positioner>
      </Popover.Portal>
    </Popover.Root>
  )
}

export function FloatingSamples({ zh }: Sample) {
  return (
    <article className={layout.page}>
      <h1>Floating Surface</h1>
      <div className={styles.compare}>
        {['A · Shadow', 'B · Hairline + Shadow'].map((title, i) => (
          <section key={title} className={i ? styles.hairline : undefined}>
            <h2>{title}</h2>
            <div className={styles.scene} data-surface="canvas">
              <span className={layout.meta}>Canvas</span>
              <ImageTools zh={zh} />
            </div>
            <Card variant="surface" padding="none">
              <div className={styles.scene}>
                <span className={layout.meta}>Surface</span>
                <ImageTools zh={zh} />
              </div>
            </Card>
            <div className={styles.scene}>
              <img src={coast} alt="" />
              <ImageTools zh={zh} />
            </div>
          </section>
        ))}
      </div>
      <h2>{zh ? '滚动与定位' : 'Scrolling and positioning'}</h2>
      <p className={layout.meta}>
        {zh
          ? '打开详情，滚动列表观察跟随与翻转。展开全部图片可在浮层内滚动。'
          : 'Open details and scroll the list to move the anchor. Expand all images to scroll inside the panel.'}
      </p>
      <ScrollArea label={zh ? '图片列表' : 'Image list'} className={styles.anchors}>
        {photos.slice(0, 6).map(photo => (
          <div key={photo.name} className={styles.file}>
            <img src={photo.src} alt="" />
            {photo.name}
            <Anchor name={photo.name} zh={zh} />
          </div>
        ))}
      </ScrollArea>
    </article>
  )
}
