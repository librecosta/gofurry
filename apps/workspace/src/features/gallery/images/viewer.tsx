import { PlayIcon } from '@phosphor-icons/react/dist/csr/Play'
import { StopIcon } from '@phosphor-icons/react/dist/csr/Stop'
import { useGalleryPreferences } from '../../../i18n/galleryPreferences'
import { stopPlayback } from './Motion'
import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { Dialog } from '@base-ui/react/dialog'
import { XIcon } from '@phosphor-icons/react/dist/csr/X'
import { CaretLeftIcon } from '@phosphor-icons/react/dist/csr/CaretLeft'
import { CaretRightIcon } from '@phosphor-icons/react/dist/csr/CaretRight'
import { MagnifyingGlassPlusIcon } from '@phosphor-icons/react/dist/csr/MagnifyingGlassPlus'
import { MagnifyingGlassMinusIcon } from '@phosphor-icons/react/dist/csr/MagnifyingGlassMinus'
import { CornersOutIcon } from '@phosphor-icons/react/dist/csr/CornersOut'
import { CornersInIcon } from '@phosphor-icons/react/dist/csr/CornersIn'
import { InfoIcon } from '@phosphor-icons/react/dist/csr/Info'
import { DownloadSimpleIcon } from '@phosphor-icons/react/dist/csr/DownloadSimple'
import { DotsThreeIcon } from '@phosphor-icons/react/dist/csr/DotsThree'
import { FrameCornersIcon } from '@phosphor-icons/react/dist/csr/FrameCorners'
import { NumberSquareOneIcon } from '@phosphor-icons/react/dist/csr/NumberSquareOne'
import { ToolIcon } from '../../../ui/actions/ToolIcon'
import { InlineNotice } from '../../../ui/feedback/InlineNotice'
import { ScrollArea } from '../../../ui/components/ScrollArea'
import { Drawer } from '../../../ui/floating/Drawer'
import { Menu, MenuItem, MenuSeparator } from '../../../ui/floating/Menu'
import { ImageCommands } from './ImageItem'
import { Details } from './Details'
import { useZoom } from '@gofurry/browser/use-zoom'
import { useMobile } from '../../../app/shell/useMobile'
import { useOperations } from '../organize/Operations'
import type { Picture, CollectionProps } from './images'
import { imageText } from './image-text'
import { galleryText } from '../folders/gallery-text'
import { organizeText } from '../organize/organize-text'
import { SignedImage } from './signed-image'
import styles from './Viewer.module.scss'

type Props = CollectionProps & { image: Picture }
export function Viewer(props: Props) {
  const { collection, locale, image } = props
  const { page, index, select } = collection
  const [full, setFull] = useState(false)
  const narrow = useMobile()
  const [side, setSide] = useState(!narrow)
  const [drawer, sheet] = useState(false)
  const [originalID, original] = useState<string>()
  const initial = useRef(image.id)
  if (collection.paged) initial.current = image.id
  const keyboard = useRef<(key: string) => void>(undefined)
  const closeButton = useRef<HTMLButtonElement>(null)
  const info = useRef<HTMLButtonElement>(null)
  const over = narrow || full
  const open = over ? drawer : side
  const toggle = over ? sheet : setSide
  const ops = useOperations(props)
  const i = imageText[locale],
    text = organizeText[locale]
  const close = () => select(undefined)
  const canNext =
    index + 1 < page.images.length ||
    (collection.paged ? collection.number < collection.pageCount && !collection.loading : !!page.next_cursor)
  const navigate = (forward: boolean) => collection.step(forward ? 1 : -1)
  const { playback } = useGalleryPreferences()
  const isOriginal = originalID === image.id
  useEffect(() => {
    stopPlayback()
    original(
      image.animation && playback === 'hover' && !matchMedia('(prefers-reduced-motion: reduce)').matches
        ? image.id
        : undefined,
    )
  }, [image.id, image.content_id, playback])
  useEffect(() => {
    if (!over) sheet(false)
  }, [over])
  const ownsScreen = useRef(false)
  useEffect(() => {
    const change = () => {
      if (ownsScreen.current && !document.fullscreenElement) {
        setFull(false)
        ownsScreen.current = false
      }
    }
    document.addEventListener('fullscreenchange', change)
    return () => {
      document.removeEventListener('fullscreenchange', change)
      if (ownsScreen.current && document.fullscreenElement) void document.exitFullscreen().catch(() => {})
    }
  }, [])
  function fullscreen() {
    if (full && ownsScreen.current && document.fullscreenElement)
      void document.exitFullscreen().catch(() => {})
    else if (!full && document.fullscreenEnabled && !document.fullscreenElement) {
      ownsScreen.current = true
      void document.documentElement.requestFullscreen().catch(() => {
        ownsScreen.current = false
      })
    }
    setFull(!full)
  }
  const details = (
    <Details key={image.content_id} {...props} ops={ops} edit={() => ops.command('edit', image)} />
  )
  return (
    <Dialog.Root
      open
      onOpenChange={next => {
        if (!next) close()
      }}
    >
      <Dialog.Portal data-workspace-design="" className={styles.layer}>
        <Dialog.Popup
          aria-modal="true"
          onKeyDown={e => {
            if (
              e.defaultPrevented ||
              e.ctrlKey ||
              e.metaKey ||
              e.altKey ||
              !e.currentTarget.contains(e.target as Node) ||
              (e.target as Element).closest('form,input,textarea')
            )
              return
            if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
              navigate(e.key === 'ArrowRight')
              e.preventDefault()
            } else if (['+', '=', '-'].includes(e.key)) {
              keyboard.current?.(e.key)
              e.preventDefault()
            }
          }}
          className={styles.viewer}
          data-viewer=""
          data-full={full}
          initialFocus={closeButton}
          finalFocus={() => {
            const origin = document.querySelector<HTMLElement>(
              '[data-photo="' + CSS.escape(initial.current) + '"]',
            )
            if (collection.paged) origin?.scrollIntoView({ block: 'nearest' })
            return origin ?? document.querySelector<HTMLElement>('main h1')
          }}
        >
          <header className={styles.heading}>
            <Dialog.Title title={image.original_filename}>{image.original_filename}</Dialog.Title>
            <ToolIcon
              aria-label={i.download}
              loading={ops.downloading}
              onClick={() => void ops.download(image)}
            >
              <DownloadSimpleIcon />
            </ToolIcon>
            {image.animation && (
              <ToolIcon
                aria-label={
                  isOriginal
                    ? locale === 'zh'
                      ? '停止播放'
                      : 'Stop animation'
                    : locale === 'zh'
                      ? '播放'
                      : 'Play animation'
                }
                onClick={() => original(isOriginal ? undefined : image.id)}
              >
                {isOriginal ? <StopIcon /> : <PlayIcon />}
              </ToolIcon>
            )}
            <ToolIcon ref={info} aria-label={i.info} aria-expanded={open} onClick={() => toggle(!open)}>
              <InfoIcon />
            </ToolIcon>
            <ToolIcon aria-label={full ? i.exit : i.fullscreen} onClick={fullscreen}>
              {full ? <CornersInIcon /> : <CornersOutIcon />}
            </ToolIcon>
            <Menu
              align="end"
              label={i.actions}
              trigger={
                <ToolIcon aria-label={i.actions}>
                  <DotsThreeIcon />
                </ToolIcon>
              }
            >
              {!image.animation && image.mime !== 'image/heic' && (
                <MenuItem
                  label={isOriginal ? i.preview : i.original}
                  onClick={() => original(isOriginal ? undefined : image.id)}
                />
              )}
              {!image.animation && image.mime !== 'image/heic' && <MenuSeparator />}
              <ImageCommands ops={ops} image={image} locale={locale} />
            </Menu>
            <ToolIcon ref={closeButton} aria-label={i.close} onClick={close}>
              <XIcon />
            </ToolIcon>
          </header>
          {ops.error && (
            <InlineNotice tone="error" live="assertive" close={{ label: text.close, onClick: ops.dismiss }}>
              {ops.error}
            </InlineNotice>
          )}
          {collection.failed && (
            <InlineNotice
              tone="error"
              action={{ label: galleryText[locale].retry, onClick: () => void collection.loadMore() }}
            >
              {i.failed}
            </InlineNotice>
          )}
          <div className={styles.body}>
            <Media
              keyboard={keyboard}
              {...props}
              navigate={navigate}
              canNext={canNext}
              isOriginal={isOriginal}
              actual={() => {
                if (!image.animation && image.mime !== 'image/heic') original(image.id)
              }}
              close={close}
            />
            {!over && side && (
              <ScrollArea className={styles.info} label={i.info} key={'details-' + image.id}>
                {details}
              </ScrollArea>
            )}
          </div>
          {over && drawer ? (
            <Drawer open title={i.info} onOpenChange={sheet} finalFocus={info} closeLabel={text.close}>
              {details}
              {ops.dialogs}
            </Drawer>
          ) : (
            ops.dialogs
          )}
        </Dialog.Popup>
      </Dialog.Portal>
    </Dialog.Root>
  )
}

function Media({
  keyboard,
  isOriginal,
  actual,
  navigate,
  canNext,
  close,
  ...props
}: Props & {
  keyboard: React.RefObject<((key: string) => void) | undefined>
  isOriginal: boolean
  actual: () => void
  navigate: (forward: boolean) => void
  canNext: boolean
  close: () => void
}) {
  const { collection, image, locale } = props
  const z = useZoom(image.id, image.width, image.height, navigate, close)
  const text = imageText[locale]
  const plus = () => z.adjust(z.zoom * 1.5)
  const minus = () => z.adjust(z.zoom / 1.5)
  useLayoutEffect(() => {
    keyboard.current = key => (key === '-' ? minus() : plus())
    return () => {
      keyboard.current = undefined
    }
  })
  return (
    <div className={styles.media}>
      <div className={styles.frame}>
        <div
          className={styles.stage}
          data-stage=""
          data-pan={z.movable || undefined}
          ref={z.ref}
          {...z.events}
        >
          <div style={z.style}>
            <SignedImage
              key={image.content_id + '-' + isOriginal}
              {...props}
              use={isOriginal ? 'original' : 'preview'}
            />
          </div>
        </div>
        <ToolIcon
          className={styles.prev}
          aria-label={text.previous}
          disabled={!collection.index && (!collection.paged || collection.number <= 1 || collection.loading)}
          onClick={() => navigate(false)}
        >
          <CaretLeftIcon />
        </ToolIcon>
        <ToolIcon
          className={styles.next}
          aria-label={text.next}
          disabled={!canNext}
          onClick={() => navigate(true)}
        >
          <CaretRightIcon />
        </ToolIcon>
      </div>
      <div className={styles.controls}>
        <ToolIcon aria-label={text.out} onClick={minus} disabled={z.zoom <= z.min}>
          <MagnifyingGlassMinusIcon />
        </ToolIcon>
        <output>{Math.max(0.01, Math.round(z.zoom * 10000) / 100)}%</output>
        <ToolIcon aria-label={text.in} onClick={plus} disabled={z.zoom >= z.max}>
          <MagnifyingGlassPlusIcon />
        </ToolIcon>
        <ToolIcon aria-label={text.fit} onClick={() => z.reset()}>
          <FrameCornersIcon />
        </ToolIcon>
        <ToolIcon
          aria-label={text.actual}
          onClick={() => {
            actual()
            z.reset(true)
          }}
        >
          <NumberSquareOneIcon />
        </ToolIcon>
      </div>
    </div>
  )
}
