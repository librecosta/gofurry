import { memo, useImperativeHandle, useState, useRef, type Ref } from 'react'
import { createPortal } from 'react-dom'
import { FolderIcon } from '@phosphor-icons/react/dist/csr/Folder'
import { ImagesSquareIcon } from '@phosphor-icons/react/dist/csr/ImagesSquare'
import { ProhibitIcon } from '@phosphor-icons/react/dist/csr/Prohibit'
import type { Picture } from './images/images'
import styles from './Drag.module.scss'

type Preview = { name: string } | { count: number; photos: HTMLImageElement[] }
// Reuse decoded thumbnails. No private URLs in native drag data or new requests.
export function thumbnails(first: Picture, rows: Picture[]) {
  const photos: HTMLImageElement[] = []
  for (const row of [first, ...rows.filter(r => r !== first).slice(0, 2)]) {
    const main = document.querySelector('[data-photo="' + CSS.escape(row.id) + '"]')
    const img = main?.querySelector('img')
    if (img?.complete && img.naturalWidth) photos.push(img)
  }
  return photos
}
function Stack({ photos, count }: Extract<Preview, { count: number }>) {
  return (
    <div className={styles.stack}>
      {!photos.length && <ImagesSquareIcon />}
      {photos.map((photo, index) => (
        <canvas
          key={index}
          width={104}
          height={104}
          style={{ zIndex: 3 - index }}
          ref={el => {
            if (!el) return
            const w = photo.naturalWidth,
              h = photo.naturalHeight,
              crop = Math.min(w, h)
            if (crop)
              el.getContext('2d')?.drawImage(
                photo,
                (w - crop) / 2,
                (h - crop) / 2,
                crop,
                crop,
                0,
                0,
                104,
                104,
              )
          }}
        />
      ))}
      {count > 1 && <strong>{count}</strong>}
    </div>
  )
}

export type PreviewHandle = {
  show: (preview?: Preview) => void
  element: () => HTMLDivElement | null
}

// Mount the preview independently. Picking up a resource must not reconcile
// the entire folder tree and every loaded image to draw three thumbnails.
export const DragPreview = memo(function DragPreview({ ref }: { ref: Ref<PreviewHandle> }) {
  const [preview, show] = useState<Preview>()
  const layer = useRef<HTMLDivElement>(null)
  useImperativeHandle(ref, () => ({ show, element: () => layer.current }), [])
  return (
    preview &&
    createPortal(
      <div
        aria-hidden="true"
        data-workspace-design=""
        data-drag-preview=""
        ref={layer}
        className={styles.layer}
      >
        {'name' in preview ? (
          <span className={styles.preview}>
            <FolderIcon weight="duotone" />
            <bdi>{preview.name}</bdi>
          </span>
        ) : (
          <Stack {...preview} />
        )}
        <ProhibitIcon className={styles.prohibit} weight="bold" />
      </div>,
      document.body,
    )
  )
})
