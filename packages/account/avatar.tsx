import { type CSSProperties, type ReactNode, useLayoutEffect, useRef, useState } from 'react'
import type { AvatarImages } from './profile'
import amber from './amber.svg?no-inline'
import styles from './avatar.module.scss'

export type AvatarShape = 'square' | 'soft-square' | 'circle'
export type { AvatarImages } from './profile'

type FrameProps = {
  size: number
  shape?: AvatarShape
  alt?: string
  className?: string
}

export function AvatarFrame({ size, shape = 'circle', alt = '', className, children }: FrameProps & { children?: ReactNode }) {
  return <span className={[styles.avatar, className].filter(Boolean).join(' ')} data-shape={shape} style={{ '--avatar-size': size + 'px' } as CSSProperties}
    role={alt ? 'img' : undefined} aria-label={alt || undefined} aria-hidden={!alt || undefined}>
    {children}
  </span>
}

export function Avatar({ avatar, loading, ...frame }: FrameProps & {
  avatar?: AvatarImages | null
  loading?: 'lazy' | 'eager'
}) {
  const images = avatar?.small?.trim() && avatar.medium?.trim() && avatar.large?.trim() ? avatar : null
  return <AvatarFrame {...frame}>
    {images ? <Photo key={JSON.stringify(images)} images={images} size={frame.size} loading={loading} />
      : <img alt="" src={amber} data-default="" />}
  </AvatarFrame>
}

function Photo({ images, size, loading }: { images: AvatarImages; size: number; loading?: 'lazy' | 'eager' }) {
  const [state, setState] = useState<'loading' | 'loaded' | 'failed'>('loading')
  const image = useRef<HTMLImageElement>(null)
  useLayoutEffect(() => {
    // SSR images can settle before React attaches the load and error handlers.
    const node = image.current
    if (node?.complete) setState(node.naturalWidth ? 'loaded' : 'failed')
  }, [])
  if (state === 'failed') return <img key="fallback" alt="" src={amber} data-default="" />
  return <img ref={image} alt="" src={images.small} loading={loading} decoding="async" data-state={state}
    sizes={size + 'px'} srcSet={`${images.small} 64w, ${images.medium} 256w, ${images.large} 512w`}
    onLoad={() => setState('loaded')} onError={() => setState('failed')} />
}
