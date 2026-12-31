import { useState, type ReactNode } from 'react'
import { Dialog } from '@base-ui/react/dialog'
import { useZoom } from '@gofurry/browser/use-zoom'
import { CaretLeftIcon } from '@phosphor-icons/react/dist/ssr/CaretLeft'
import { CaretRightIcon } from '@phosphor-icons/react/dist/ssr/CaretRight'
import { MagnifyingGlassPlusIcon } from '@phosphor-icons/react/dist/ssr/MagnifyingGlassPlus'
import { MagnifyingGlassMinusIcon } from '@phosphor-icons/react/dist/ssr/MagnifyingGlassMinus'
import { CornersOutIcon } from '@phosphor-icons/react/dist/ssr/CornersOut'
import { ArrowsOutLineHorizontalIcon } from '@phosphor-icons/react/dist/ssr/ArrowsOutLineHorizontal'
import { NumberSquareOneIcon } from '@phosphor-icons/react/dist/ssr/NumberSquareOne'
import { DownloadSimpleIcon } from '@phosphor-icons/react/dist/ssr/DownloadSimple'
import { XIcon } from '@phosphor-icons/react/dist/ssr/X'
import { usePreferences } from '../../preferences'
import { Button, IconButton } from './actions'
import { Spinner } from './feedback'
import { Tooltip } from './overlays'
import s from './image-viewer.module.scss'

type Props = {
  alt?: string
  src: string
  index: number
  count: number
  onSelect: (index: number) => void
  onClose: () => void
  saving?: boolean
  save?: () => void
  error: boolean
  retry: () => void
  onError: () => void
}

export function ImageViewer(props: Props) {
  const { locale } = usePreferences()
  return (
    <Dialog.Root
      open
      onOpenChange={open => {
        if (!open) props.onClose()
      }}
    >
      <Dialog.Portal>
        <Dialog.Popup
          aria-label={locale === 'zh' ? '图片预览' : 'Image viewer'}
          className={s.viewer}
          onKeyDown={e => {
            const delta = e.key === 'ArrowLeft' ? -1 : e.key === 'ArrowRight' ? 1 : 0
            if (!delta) return
            e.preventDefault()
            const next = props.index + delta
            if (next >= 0 && next < props.count) props.onSelect(next)
          }}
        >
          <Canvas {...props} />
        </Dialog.Popup>
      </Dialog.Portal>
    </Dialog.Root>
  )
}

function Canvas({ alt, src, index, count, onSelect, onClose, error, retry, onError, saving, save }: Props) {
  const zh = usePreferences().locale === 'zh'
  const [image, loaded] = useState<{ src: string; w: number; h: number }>()
  const ready = !!src && image?.src === src && !error
  const w = ready ? image.w : 1,
    h = ready ? image.h : 1
  const z = useZoom(
    src,
    w,
    h,
    forward => {
      const next = index + (forward ? 1 : -1)
      if (next >= 0 && next < count) onSelect(next)
    },
    onClose,
    true,
  )
  function tool(label: string, icon: ReactNode, click: () => void, disabled = !ready) {
    return (
      <Tooltip
        side="bottom"
        trigger={
          <IconButton aria-label={label} disabled={disabled} onClick={click}>
            {icon}
          </IconButton>
        }
      >
        {label}
      </Tooltip>
    )
  }
  return (
    <>
      <div className={s.top}>
        {count > 1 && (
          <output>
            {index + 1} / {count}
          </output>
        )}
        <div className={s.tools}>
          {count > 1 && (
            <>
              {tool(
                zh ? '上一张' : 'Previous image',
                <CaretLeftIcon />,
                () => onSelect(index - 1),
                index === 0,
              )}
              {tool(
                zh ? '下一张' : 'Next image',
                <CaretRightIcon />,
                () => onSelect(index + 1),
                index === count - 1,
              )}
            </>
          )}
          {tool(
            zh ? '缩小' : 'Zoom out',
            <MagnifyingGlassMinusIcon />,
            () => z.adjust(z.zoom / 1.4),
            !ready || z.zoom <= z.min,
          )}
          {tool(
            zh ? '放大' : 'Zoom in',
            <MagnifyingGlassPlusIcon />,
            () => z.adjust(z.zoom * 1.4),
            !ready || z.zoom >= z.max,
          )}
          {tool(zh ? '适应窗口' : 'Fit to window', <CornersOutIcon />, () => z.reset())}
          {tool(zh ? '适应宽度' : 'Fit width', <ArrowsOutLineHorizontalIcon />, z.fitWidth)}
          {tool(zh ? '原始尺寸' : 'Actual size', <NumberSquareOneIcon />, () => z.reset(true))}
          {save && tool(zh ? '下载' : 'Download', <DownloadSimpleIcon />, save, !ready || saving)}
          {tool(zh ? '关闭' : 'Close', <XIcon />, onClose, false)}
        </div>
      </div>
      <div className={s.canvas} ref={z.ref} {...z.events} onDoubleClick={() => { if (ready) z.reset(z.zoom !== 1) }} data-pan={z.movable || undefined}>
        {error ? (
          <Button variant="secondary" onClick={retry}>
            {zh ? '加载失败，重试' : 'Retry'}
          </Button>
        ) : (
          <>
            {!ready && <Spinner label={zh ? '加载图片' : 'Loading image'} />}
            {src && (
              <img
                key={src}
                src={src}
                draggable={false}
                referrerPolicy="no-referrer"
                alt={alt ?? (zh ? '附件预览' : 'Attachment preview')}
                style={{
                  width: w,
                  height: h,
                  visibility: ready ? 'visible' : 'hidden',
                  transform: z.style.transform + ' scale(' + z.zoom + ')',
                }}
                onLoad={({ currentTarget: el }) => loaded({ src, w: el.naturalWidth, h: el.naturalHeight })}
                onError={onError}
              />
            )}
          </>
        )}
      </div>
    </>
  )
}
