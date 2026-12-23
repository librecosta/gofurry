import { type CSSProperties, useLayoutEffect, useRef, useState } from 'react'
import type { AvatarImages } from '@gofurry/account/profile'
import amber from '../assets/amber.svg?no-inline'
import styles from './avatar.module.scss'

export type AvatarShape = 'square' | 'soft-square' | 'circle'
export type { AvatarImages } from '@gofurry/account/profile'

type Props = {
  avatar?: AvatarImages | null
  size: number
  shape?: AvatarShape
  alt?: string
}

export function Avatar({ avatar, size, shape = 'circle', alt = '' }: Props) {
  const images = avatar?.small?.trim() && avatar.medium?.trim() && avatar.large?.trim() ? avatar : null
  return <span className={styles.avatar} data-shape={shape} style={{ '--avatar-size': size + 'px' } as CSSProperties}
    role={alt ? 'img' : undefined} aria-label={alt || undefined} aria-hidden={!alt || undefined}>
    {images ? <Photo key={JSON.stringify(images)} images={images} size={size} />
      : <img alt="" src={amber} data-default="" />}
  </span>
}

function Photo({ images, size }: { images: AvatarImages; size: number }) {
  const [state, setState] = useState<'loading' | 'loaded' | 'failed'>('loading')
  const image = useRef<HTMLImageElement>(null)
  useLayoutEffect(() => {
    // SSR images can settle before React attaches the load and error handlers.
    const node = image.current
    if (node?.complete) setState(node.naturalWidth ? 'loaded' : 'failed')
  }, [])
  if (state === 'failed') return <img key="fallback" alt="" src={amber} data-default="" />
  return <img ref={image} alt="" src={images.small} decoding="async" data-state={state}
    sizes={size + 'px'} srcSet={`${images.small} 64w, ${images.medium} 256w, ${images.large} 512w`}
    onLoad={() => setState('loaded')} onError={() => setState('failed')} />
}
