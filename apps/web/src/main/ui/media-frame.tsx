import { useCallback, useState, type ComponentPropsWithoutRef } from 'react'
import { ImageIcon } from '@phosphor-icons/react/dist/ssr/Image'
import { cx } from '../../styles/classes'
import { EmptyState, Skeleton } from './feedback'
import styles from './media-frame.module.scss'

export type MediaFrameProps = Pick<ComponentPropsWithoutRef<'img'>, 'alt' | 'src' | 'loading' | 'fetchPriority'> & {
  alt: string
  ratio: 'game' | 'landscape' | 'portrait' | 'square'
  fit?: 'cover' | 'contain'
  position?: string
  emptyLabel?: string
  errorLabel?: string
  className?: string
}

export function MediaFrame({
  ratio, fit = 'cover', className, src, emptyLabel = 'No image available', errorLabel = 'Image unavailable', ...image
}: MediaFrameProps) {
  return <div className={cx(styles.frame, className)} data-ratio={ratio} data-fit={fit}>
    {src ? <MediaImage key={src} {...image} src={src} errorLabel={errorLabel} /> : <MediaFallback label={emptyLabel} />}
  </div>
}

function MediaImage({ position, errorLabel, ...image }: Pick<MediaFrameProps, 'alt' | 'position' | 'loading' | 'fetchPriority'> & {
  src: string; errorLabel: string
}) {
  const [status, setStatus] = useState<'loading' | 'ready' | 'failed'>('loading')
  const checkCachedImage = useCallback((element: HTMLImageElement | null) => {
    if (element?.complete) setStatus(element.naturalWidth > 0 ? 'ready' : 'failed')
  }, [])
  if (status === 'failed') return <MediaFallback label={errorLabel} alt={image.alt} />
  return <>
    {status === 'loading' && <Skeleton className={styles.placeholder} />}
    <img {...image}
      className={styles.image}
      style={position ? { objectPosition: position } : undefined}
      ref={checkCachedImage}
      onLoad={() => setStatus('ready')}
      onError={() => setStatus('failed')}
    />
  </>
}

function MediaFallback({ label, alt }: { label: string; alt?: string }) {
  return <div className={styles.fallback}>
    {alt && <span className={styles.accessible}>{alt}. </span>}
    <EmptyState title={label} heading="p" className={styles.message} icon={<ImageIcon size={24} aria-hidden="true" />} />
  </div>
}
