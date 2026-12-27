import { useEffect, useRef, useState } from 'react'
import { ImageBrokenIcon } from '@phosphor-icons/react/dist/csr/ImageBroken'
import { Skeleton } from '../../../ui/feedback/Loading'
import { Button } from '../../../ui/actions/Actions'
import type { Locale } from '../../../i18n/preferences'
import { galleryText } from '../folders/gallery-text'
import { imageText } from './image-text'
import type { Collection, Picture, Use } from './images'
import styles from './Images.module.scss'

type Props = {
  collection: Collection
  image: Picture
  locale: Locale
  use: Exclude<Use, 'download'>
  eager?: boolean
  decorative?: boolean
  retry?: number
  onFailure?: (failed: boolean) => void
}
export function SignedImage({
  collection,
  image,
  locale,
  use,
  eager,
  decorative,
  retry = 0,
  onFailure,
}: Props) {
  const ref = useRef<HTMLSpanElement>(null)
  const [visible, setVisible] = useState(eager || use !== 'thumbnail')
  const [url, setURL] = useState('')
  const [failed, setFailed] = useState(false)
  const [loaded, ready] = useState(false)
  const [attempt, renew] = useState(0)
  const { links, gallery } = collection
  useEffect(() => {
    if (visible) return
    if (typeof IntersectionObserver === 'undefined') {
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
      { root: ref.current?.closest('[role=region]'), rootMargin: '160px' },
    )
    observer.observe(ref.current!)
    return () => observer.disconnect()
  }, [visible])
  useEffect(() => {
    if (!visible || !gallery.tag) return
    const op = new AbortController()
    setFailed(false)
    onFailure?.(false)
    setURL('')
    ready(false)
    links
      .get(image, use, gallery.tag, op.signal, attempt + retry > 0)
      .then(value => {
        if (!op.signal.aborted) setURL(value)
      })
      .catch(reason => {
        if (!op.signal.aborted && !gallery.sessionChanged(reason)) {
          setFailed(true)
          onFailure?.(true)
        }
      })
    return () => op.abort()
  }, [visible, image.id, use, attempt, retry])
  return (
    <span
      className={styles.asset}
      ref={ref}
      data-image-state={failed ? 'failed' : loaded ? 'ready' : 'loading'}
    >
      {failed ? (
        <span className={styles.fallback} title={imageText[locale].unavailable}>
          <ImageBrokenIcon aria-hidden />
          {!decorative && (
            <>
              {imageText[locale].unavailable}
              <Button size="sm" onClick={() => renew(n => n + 1)}>
                {galleryText[locale].retry}
              </Button>
            </>
          )}
        </span>
      ) : (
        <>
          {!loaded && <Skeleton shape="block" width="100%" radius="sm" />}
          {url && (
            <img
              draggable={false}
              alt={decorative ? '' : image.original_filename}
              referrerPolicy="no-referrer"
              decoding="async"
              src={url}
              onLoad={() => ready(true)}
              onError={() => {
                if (!attempt && !retry) renew(1)
                else {
                  setFailed(true)
                  onFailure?.(true)
                }
              }}
            />
          )}
        </>
      )}
    </span>
  )
}
