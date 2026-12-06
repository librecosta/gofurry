import { useCallback, useId, useState, type ComponentPropsWithoutRef, type CSSProperties } from 'react'
import { Link as RouterLink } from '@tanstack/react-router'
import { ImageIcon } from '@phosphor-icons/react/dist/ssr/Image'
import { isPublicMainPath, type Locale } from '../../locale-path'
import styles from './linked-media.module.scss'

export const advertisementFormats = {
  portrait: { width: 800, height: 1000 },
  compact: { width: 1080, height: 360 },
  wide: { width: 1200, height: 300 },
} as const

export type AdvertisementFormat = keyof typeof advertisementFormats
export type AdvertisementLabelPosition = 'top-left' | 'top-right' | 'bottom-left' | 'bottom-right'

type LinkedImage = Pick<ComponentPropsWithoutRef<'img'>, 'loading' | 'fetchPriority'> & {
  src: string
  alt: string
  href: string
}
type Dimensions = { width: number; height: number }
type AdLabel = { text: string; lang: string; position: AdvertisementLabelPosition }

export function Advertisement({ creative, format, locale, labelPosition = 'bottom-right' }: {
  creative?: LinkedImage | null
  format: AdvertisementFormat
  locale: Locale
  labelPosition?: AdvertisementLabelPosition
}) {
  if (!creative || !usableImage(creative)) return null
  const label = locale === 'zh' ? { text: '广告', lang: 'zh-Hans' } : { text: 'AD', lang: 'en' }

  return <ImagePlacement key={creative.src} {...creative} {...advertisementFormats[format]}
    adLabel={{ ...label, position: labelPosition }} />
}

export type BannerProps = LinkedImage & Dimensions & {
  errorLabel?: string
  fit?: 'contain' | 'cover'
  source?: { media: string; srcSet: string }
}

export function Banner({ errorLabel = 'Image unavailable', fit = 'contain', source, ...image }: BannerProps) {
  if (!usableImage(image) || ![image.width, image.height].every(value => Number.isSafeInteger(value) && value > 0)) return null
  return <ImagePlacement key={image.src} {...image} errorLabel={errorLabel} fit={fit} source={source} />
}

function usableImage({ src, alt, href }: LinkedImage) {
  if (!src.trim() || !alt.trim() || href.includes('\\')) return false
  if (href.startsWith('/')) return !href.startsWith('//')
  if (!/^https?:\/\//i.test(href)) return false
  try {
    return Boolean(new URL(href).hostname)
  } catch {
    return false
  }
}

function ImagePlacement({ href, width, height, adLabel, errorLabel, fit, source, ...image }: LinkedImage & Dimensions & {
  adLabel?: AdLabel
  errorLabel?: string
  fit?: BannerProps['fit']
  source?: BannerProps['source']
}) {
  const description = useId()
  const [imageRatio, setImageRatio] = useState<number | null>()
  const checkImage = useCallback((element: HTMLImageElement | null) => {
    if (element?.complete) setImageRatio(element.naturalHeight ? element.naturalWidth / element.naturalHeight : null)
  }, [])
  const failed = imageRatio === null
  if (failed && adLabel) return null

  const props = {
    className: styles.placement,
    style: { aspectRatio: width / height, '--image-aspect': imageRatio ?? width / height } as CSSProperties,
    'aria-label': image.alt,
    'aria-describedby': adLabel || failed ? description : undefined,
    'data-banner': !adLabel || undefined,
    'data-fit': fit,
    rel: adLabel ? 'sponsored' : undefined,
  }
  const picture = <img {...image} width={width} height={height} ref={checkImage}
    onLoad={event => checkImage(event.currentTarget)} onError={() => setImageRatio(null)} />
  const content = <>
    <span className={styles.artwork} hidden={failed}>
      {source ? <picture><source {...source} />{picture}</picture> : picture}
      {adLabel && <span id={description} className={styles.label} data-position={adLabel.position} lang={adLabel.lang}>
        {adLabel.text}
      </span>}
    </span>
    {failed && <span id={description} className={styles.fallback}><ImageIcon size={20} aria-hidden="true" />{errorLabel}</span>}
  </>

  const pathname = href.split(/[?#]/, 1)[0]
  return href.startsWith('/') && isPublicMainPath(pathname)
    ? <RouterLink {...props} to={pathname} href={href}>{content}</RouterLink>
    : <a {...props} href={href}>{content}</a>
}
