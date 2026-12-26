import { useEffect, useRef, useState } from 'react'
import type { Locale } from '../../../i18n/preferences'
import { galleryText } from '../folders/gallery-text'
import { imageText } from './image-text'
import type { Collection, Picture, Use } from './images'

type Props = { collection: Collection; image: Picture; locale: Locale }

export function SignedImage({ collection, image, locale, use }: { use: Exclude<Use, 'download'> } & Props) {
  const ref = useRef<HTMLDivElement>(null)
  const [visible, setVisible] = useState(use !== 'thumbnail')
  const [url, setURL] = useState('')
  const [failed, setFailed] = useState(false)
  const [attempt, retry] = useState(0)
  const { links, gallery } = collection
  useEffect(() => {
    if (use !== 'thumbnail' || typeof IntersectionObserver === 'undefined') {
      setVisible(true)
      return
    }
    const observer = new IntersectionObserver(
      entries => {
        if (entries.some(e => e.isIntersecting)) {
          setVisible(true)
          observer.disconnect()
        }
      },
      // Desktop scrolls inside main, mobile in the document. Apply the preload margin only once.
      'scrollMargin' in IntersectionObserver.prototype ? { scrollMargin: '160px' } : { rootMargin: '160px' },
    )
    observer.observe(ref.current!)
    return () => observer.disconnect()
  }, [use])
  useEffect(() => {
    if (!visible || !gallery.tag) return
    const controller = new AbortController()
    setFailed(false)
    setURL('')
    links
      .get(image, use, gallery.tag, controller.signal, attempt > 0)
      .then(value => {
        if (!controller.signal.aborted) setURL(value)
      })
      .catch(reason => {
        if (!controller.signal.aborted && !gallery.sessionChanged(reason)) setFailed(true)
      })
    return () => controller.abort()
  }, [visible, image.id, use, attempt])
  return (
    <div className="asset" ref={ref}>
      {failed ? (
        <span>
          {imageText[locale].unavailable}
          {use !== 'thumbnail' && (
            <button onClick={() => retry(v => v + 1)}>{galleryText[locale].retry}</button>
          )}
        </span>
      ) : url ? (
        <img
          draggable={false}
          alt={image.original_filename}
          referrerPolicy="no-referrer"
          decoding="async"
          src={url}
          onError={() => (attempt === 0 ? retry(1) : setFailed(true))}
        />
      ) : null}
    </div>
  )
}
