import { useCallback, useState, type ComponentPropsWithoutRef } from 'react'
import { ImageIcon } from '@phosphor-icons/react/dist/ssr/Image'
import { motion, type Variants } from 'motion/react'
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
  fallbackSrc?: string
  className?: string
}

type MediaFrameMotion = { imageVariants?: Variants; onImageReady?: (src: string) => void; onImageError?: () => void; preferCanvasAccess?: boolean }

export function MediaFrame({
  ratio, fit = 'cover', className, src, fallbackSrc, emptyLabel = 'No image available', errorLabel = 'Image unavailable', ...image
}: MediaFrameProps & MediaFrameMotion) {
  const imageSource = src || fallbackSrc
  return <div className={cx(styles.frame, className)} data-ratio={ratio} data-fit={fit}>
    {imageSource ? <MediaImage key={imageSource} {...image} src={imageSource}
      fallbackSrc={src !== fallbackSrc ? fallbackSrc : undefined} errorLabel={errorLabel} /> : <MediaFallback label={emptyLabel} />}
  </div>
}

function MediaImage({ position, errorLabel, imageVariants, fallbackSrc, onImageReady, onImageError, preferCanvasAccess, ...image }: Pick<MediaFrameProps, 'alt' | 'position' | 'loading' | 'fetchPriority'> & MediaFrameMotion & {
  src: string; errorLabel: string; fallbackSrc?: string
}) {
  const [status, setStatus] = useState<'loading' | 'ready' | 'failed'>('loading')
  const [cors, setCors] = useState(Boolean(preferCanvasAccess))
  const checkCachedImage = useCallback((element: HTMLImageElement | null) => {
    if (!element?.complete) return
    if (!element.naturalWidth && cors) { setCors(false); return }
    if (!element.naturalWidth && !fallbackSrc) onImageError?.()
    setStatus(element.naturalWidth > 0 ? 'ready' : 'failed')
    if (element.naturalWidth > 0) onImageReady?.(image.src)
  }, [cors, image.src, fallbackSrc, onImageReady, onImageError])
  if (status === 'failed') return fallbackSrc && fallbackSrc !== image.src
    ? <MediaImage key={fallbackSrc} {...image} src={fallbackSrc} position={position} imageVariants={imageVariants} onImageReady={onImageReady} onImageError={onImageError}
      preferCanvasAccess={preferCanvasAccess} errorLabel={errorLabel} />
    : <MediaFallback label={errorLabel} alt={image.alt} />
  const Image = imageVariants ? motion.img : 'img'
  return <>
    {status === 'loading' && <Skeleton className={styles.placeholder} />}
    <Image key={String(cors)} crossOrigin={cors ? 'anonymous' : undefined} {...image} {...(imageVariants && { variants: imageVariants })}
      className={styles.image}
      style={position ? { objectPosition: position } : undefined}
      ref={checkCachedImage}
      onLoad={event => checkCachedImage(event.currentTarget)}
      onError={() => {
        if (cors) setCors(false)
        else {
          setStatus('failed')
          if (!fallbackSrc) onImageError?.()
        }
      }}
    />
  </>
}

function MediaFallback({ label, alt }: { label: string; alt?: string }) {
  return <div className={styles.fallback}>
    {alt && <span className={styles.accessible}>{alt}. </span>}
    <EmptyState title={label} heading="p" className={styles.message} icon={<ImageIcon size={24} aria-hidden="true" />} />
  </div>
}
