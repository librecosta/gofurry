import { useContext, type ReactNode } from 'react'
import { DragContext } from '../Drag'
import type { Locale } from '../../../i18n/preferences'
import { galleryText } from '../folders/gallery-text'
import { imageText } from './image-text'
import type { GalleryState } from '../folders/folders'
import { ImageLinks, useImages } from './images'
import { Viewer } from './viewer'
import { SignedImage } from './signed-image'
import { Tools } from '../organize/tools'
import { organizeText } from '../organize/organize-text'
import './images.scss'
import '../organize/organize.scss'

export function Images({
  gallery,
  links,
  revision,
  refresh,
  locale,
  children,
}: {
  gallery: GalleryState
  links: ImageLinks
  revision: number
  refresh: () => void
  locale: Locale
  children: ReactNode
}) {
  const start = useContext(DragContext)
  const collection = useImages(gallery, links, revision, refresh)
  const { page, loading, failed, notice, index, select, load, selection } = collection
  const text = imageText[locale]
  return (
    <>
      <Tools collection={collection} locale={locale} />
      {notice && <p role="status">{text[notice]}</p>}
      {!loading &&
        !failed &&
        !page.images.length &&
        (collection.filtered ? (
          <p className="message" role="status">
            {organizeText[locale].none}
          </p>
        ) : (
          children
        ))}
      {page.images.length > 0 && (
        <div className="photos">
          {page.images.map(image => {
            const ratio = Math.max(0.33, Math.min(4, image.width / image.height))
            return (
              <button
                type="button"
                key={image.id}
                onDragStart={event => event.preventDefault()}
                onPointerDown={event => start(event, { collection, image })}
                title={image.original_filename}
                aria-label={image.original_filename}
                style={{
                  flexGrow: ratio * 10,
                  flexBasis: 'min(' + ratio * 190 + 'px, ' + ratio * 34 + 'vw)',
                  maxWidth: 'min(100%, ' + ratio * 266 + 'px)',
                  aspectRatio: String(ratio),
                }}
                aria-pressed={selection.active ? selection.picked.has(image.id) : undefined}
                onClick={e => selection.click(e, image.id, select)}
              >
                <SignedImage collection={collection} image={image} locale={locale} use="thumbnail" />
                {selection.active && (
                  <span className="pick" aria-hidden>
                    {selection.picked.has(image.id) ? '✓' : ''}
                  </span>
                )}
              </button>
            )
          })}
        </div>
      )}
      <div className="page-actions">
        {loading ? (
          <span role="status">{text.loading}</span>
        ) : failed ? (
          <span role="alert">
            {text.failed} <button onClick={() => load(page.next_cursor)}>{galleryText[locale].retry}</button>
          </span>
        ) : (
          page.next_cursor && <button onClick={() => load(page.next_cursor)}>{text.more}</button>
        )}
      </div>
      {index >= 0 && <Viewer collection={collection} image={page.images[index]} locale={locale} />}
    </>
  )
}
