import { useLayoutEffect, useRef, useState } from 'react'
import grey from './grey.svg?no-inline'
import styles from './avatar.module.scss'

export type AvatarShape = 'square' | 'soft-square' | 'circle'
export type AvatarImages = { small: string; medium: string; large: string }

type Props = {
  avatar: AvatarImages | null
  size: number
  shape?: AvatarShape
  alt?: string
  fallback?: string
}

export function Avatar({ avatar, size, shape = 'circle', alt = '', fallback = grey }: Props) {
  return <span className={styles.avatar} data-shape={shape} style={{ width: size, height: size }}
    role={alt ? 'img' : undefined} aria-label={alt || undefined} aria-hidden={!alt || undefined}>
    {avatar ? <Photo key={JSON.stringify(avatar)} images={avatar} size={size} fallback={fallback} />
      : <img alt="" src={fallback} />}
  </span>
}

function Photo({ images, size, fallback }: { images: AvatarImages; size: number; fallback: string }) {
  const [state, setState] = useState<'loading' | 'loaded' | 'failed'>('loading')
  const image = useRef<HTMLImageElement>(null)
  useLayoutEffect(() => {
    // SSR images can settle before React attaches the load and error handlers.
    const node = image.current
    if (node?.complete) setState(node.naturalWidth ? 'loaded' : 'failed')
  }, [])
  if (state === 'failed') return <img key="fallback" alt="" src={fallback} />
  return <img ref={image} alt="" src={images.small} decoding="async" data-state={state}
    sizes={size + 'px'} srcSet={`${images.small} 64w, ${images.medium} 256w, ${images.large} 512w`}
    onLoad={() => setState('loaded')} onError={() => setState('failed')} />
}
