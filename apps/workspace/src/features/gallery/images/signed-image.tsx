import { useEffect, useRef, useState } from 'react'
import { ImageBrokenIcon } from '@phosphor-icons/react/dist/csr/ImageBroken'
import { Skeleton } from '../../../ui/feedback/Loading'
import { Button } from '../../../ui/actions/Actions'
import type { Locale } from '../../../i18n/preferences'
import { galleryText } from '../folders/gallery-text'
import { imageText } from './image-text'
import type { Collection, Picture, Use } from './images'
import styles from './Images.module.scss'

export type ImageReader = {
  links: Collection['links']
  gallery: Pick<Collection['gallery'], 'tag' | 'sessionChanged'>
}
type Props = {
  collection: ImageReader
  image: Picture
  locale: Locale
  use: Exclude<Use, 'download'>
  eager?: boolean
  decorative?: boolean
  retry?: number
  onFailure?: (failed: boolean) => void
}
// One observer per scrolling area. Keep two recent batches available for
// small reversals, releasing older offscreen images and their decode surfaces.
function thumbnails(root: Element) {
  const watch = new Map<Element, (visible: boolean) => void>()
  const recent = new Set<Element>()
  const seen = new WeakSet<Element>()
  const observer = new IntersectionObserver(
    entries => {
      for (const { target, isIntersecting } of entries) {
        if (!watch.has(target)) continue
        if (isIntersecting) {
          seen.add(target)
          recent.delete(target)
          watch.get(target)!(true)
        } else if (seen.has(target)) {
          recent.add(target)
        }
      }
      while (recent.size > 96) {
        const old = recent.values().next().value!
        recent.delete(old)
        seen.delete(old)
        watch.get(old)?.(false)
      }
    },
    { root, rootMargin: '160px' },
  )
  return (node: Element, visible: (value: boolean) => void) => {
    watch.set(node, visible)
    observer.observe(node)
    return () => {
      observer.unobserve(node)
      recent.delete(node)
      watch.delete(node)
      if (!watch.size) {
        observer.disconnect()
        areas.delete(root)
      }
    }
  }
}
const areas = new WeakMap<Element, ReturnType<typeof thumbnails>>()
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
  const renewed = useRef(0)
  const { links, gallery } = collection
  useEffect(() => {
    if (eager || use !== 'thumbnail') return
    const node = ref.current!,
      root = node.closest('[role=region]')
    if (!root || typeof IntersectionObserver === 'undefined') {
      setVisible(true)
      return
    }
    const register = areas.get(root) ?? thumbnails(root)
    areas.set(root, register)
    return register(node, setVisible)
  }, [eager, use])
  useEffect(() => {
    if (!visible) {
      setURL('')
      ready(false)
      return
    }
    if (!gallery.tag) return
    const op = new AbortController()
    const force = attempt + retry > renewed.current
    setFailed(false)
    onFailure?.(false)
    setURL('')
    ready(false)
    links
      .get(image, use, gallery.tag, op.signal, force)
      .then(value => {
        if (!op.signal.aborted) {
          renewed.current = attempt + retry
          setURL(value)
        }
      })
      .catch(reason => {
        if (!op.signal.aborted && !gallery.sessionChanged(reason)) {
          setFailed(true)
          onFailure?.(true)
        }
      })
    return () => op.abort()
  }, [visible, image.id, image.content_id, use, attempt, retry])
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
          {visible && !loaded && <Skeleton shape="block" width="100%" radius="sm" />}
          {visible && url && (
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
