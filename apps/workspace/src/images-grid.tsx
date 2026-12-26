import { type ReactNode } from 'react'
import type { Locale } from './preferences'
import { galleryText } from './gallery-text'
import { imageText } from './image-text'
import type { GalleryState } from './folders'
import { ImageLinks, useImages } from './images'
import { Viewer } from './viewer'
import { SignedImage } from './signed-image'
import './images.scss'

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
  const collection = useImages(gallery, links, revision, refresh)
  const { page, loading, failed, notice, index, select, load } = collection
  const text = imageText[locale]
  return (
    <>
      {notice && <p role="status">{text[notice]}</p>}
      {!loading && !failed && !page.images.length && children}
      {page.images.length > 0 && (
        <div className="photos">
          {page.images.map(image => {
            const ratio = Math.max(0.33, Math.min(4, image.width / image.height))
            return (
              <button
                type="button"
                key={image.id}
                title={image.original_filename}
                aria-label={image.original_filename}
                style={{
                  flexGrow: ratio * 10,
                  flexBasis: 'min(' + ratio * 190 + 'px, ' + ratio * 34 + 'vw)',
                  maxWidth: 'min(100%, ' + ratio * 266 + 'px)',
                  aspectRatio: String(ratio),
                }}
                onClick={() => select(image.id)}
              >
                <SignedImage collection={collection} image={image} locale={locale} use="thumbnail" />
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
