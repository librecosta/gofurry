import { sponsoredRel } from '../../external-links'
import { ExternalLink } from '../../external-links'
import { externalURL, isLocalPath } from '../../external-url'
import { useCallback, useId, useState, type ComponentPropsWithoutRef, type CSSProperties } from 'react'
import { Link as RouterLink } from '@tanstack/react-router'
import { ImageIcon } from '@phosphor-icons/react/dist/ssr/Image'
import { isPublicMainPath, type Locale } from '../../locale-path'
import styles from './linked-media.module.scss'
import { adClick, useAdExposure, type Delivery } from '../../advertising/delivery'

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
  still?: string
  delivery?: Delivery
  sponsoredLabel?: string
  caption?: { title: string; summary?: string }
  active?: boolean
}
export type AdvertisementCreative = LinkedImage
type Dimensions = { width: number; height: number }
type ImageSource = { media: string; srcSet: string } & Partial<Dimensions>
type AdLabel = { text: string; lang: string; position: AdvertisementLabelPosition }

export function Advertisement({ creative, fallback, fallbackSource, format, locale, labelPosition = 'bottom-right' }: {
  creative?: AdvertisementCreative | null
  fallback?: AdvertisementCreative
  fallbackSource?: ImageSource & Dimensions
  format: AdvertisementFormat
  locale: Locale
  labelPosition?: AdvertisementLabelPosition
}) {
  const [failedCreative, setFailedCreative] = useState<string>()
  const commercial = creative && creative.src !== failedCreative && usableImage(creative) ? creative : undefined
  const image = commercial ?? fallback
  if (!image || !usableImage(image)) return null
  const label = locale === 'zh' ? { text: '广告', lang: 'zh-Hans' } : { text: 'AD', lang: 'en' }

  return <ImagePlacement key={image.src} {...image} {...advertisementFormats[format]} sponsored={Boolean(commercial)}
    source={commercial ? undefined : fallbackSource} onImageError={commercial && fallback ? setFailedCreative : undefined}
    adLabel={{ ...label, position: labelPosition }} />
}

export type BannerProps = LinkedImage & Dimensions & {
  errorLabel?: string
  fit?: 'contain' | 'cover'
  source?: ImageSource
  fallback?: LinkedImage
}

export function Banner({ errorLabel = 'Image unavailable', fit = 'contain', source, fallback, width, height, ...creative }: BannerProps) {
  const [failed, setFailed] = useState<string>()
  const image = failed === creative.src && fallback ? fallback : creative
  if (!usableImage(image) || ![width, height].every(value => Number.isSafeInteger(value) && value > 0)) return null
  return <ImagePlacement key={image.src} {...image} width={width} height={height} errorLabel={errorLabel} fit={fit} source={source} onImageError={fallback ? setFailed : undefined} />
}

function usableImage({ src, alt, href }: LinkedImage) {
  return Boolean(src.trim() && alt.trim() && (isLocalPath(href) || externalURL(href)))
}

function ImagePlacement({ href, width, height, adLabel, errorLabel, fit, source, sponsored, onImageError,
  still, delivery, sponsoredLabel, caption, active = true, ...image }: LinkedImage & Dimensions & {
  adLabel?: AdLabel
  errorLabel?: string
  fit?: BannerProps['fit']
  source?: BannerProps['source']
  sponsored?: boolean
  onImageError?: (src: string) => void
}) {
  const description = useId()
  const [imageRatio, setImageRatio] = useState<number | null>()
  const fail = useCallback(() => {
    setImageRatio(null)
    onImageError?.(image.src)
  }, [image.src, onImageError])
  const checkImage = useCallback((element: HTMLImageElement | null) => {
    if (!element?.complete) return
    if (element.naturalHeight) setImageRatio(element.naturalWidth / element.naturalHeight)
    else fail()
  }, [fail])
  const failed = imageRatio === null
  const [element, setElement] = useState<HTMLElement | null>(null)
  useAdExposure(delivery, element, active && typeof imageRatio === 'number')
  const responsiveAd = Boolean(adLabel && source)
  if (failed && adLabel) return null

  const props = {
    className: styles.placement,
    style: responsiveAd ? undefined : { aspectRatio: width / height, '--image-aspect': imageRatio ?? width / height } as CSSProperties,
    'aria-label': image.alt,
    'aria-describedby': adLabel || failed ? description : undefined,
    'data-banner': !adLabel || undefined,
    'data-advertisement': Boolean(adLabel) || undefined,
    'data-responsive-ad': responsiveAd || undefined,
    'data-fit': fit,
    rel: sponsored || delivery ? sponsoredRel : undefined,
    ref: setElement,
    onClick: (event: React.MouseEvent) => adClick(delivery, event.button),
    onAuxClick: (event: React.MouseEvent) => adClick(delivery, event.button),
  }
  const picture = <img {...image} width={width} height={height} ref={checkImage}
    onLoad={event => checkImage(event.currentTarget)} onError={fail} />
  const content = <>
    <span className={styles.artwork} hidden={failed}>
      {source || still ? <picture>
        {still && <source media="(prefers-reduced-motion: reduce)" srcSet={still} />}
        {source && <source {...source} />}{picture}</picture> : picture}
      {caption && <span className={styles.caption}><strong>{caption.title}</strong>{caption.summary && <span>{caption.summary}</span>}</span>}
      {sponsoredLabel && <span className={styles.label} data-position="bottom-right">{sponsoredLabel}</span>}
      {adLabel && <span id={description} className={styles.label} data-position={adLabel.position} lang={adLabel.lang}>
        {adLabel.text}
      </span>}
    </span>
    {failed && <span id={description} className={styles.fallback}><ImageIcon size={20} aria-hidden="true" />{errorLabel}</span>}
  </>

  const pathname = href.split(/[?#]/, 1)[0]
  return href.startsWith('/') && isPublicMainPath(pathname)
    ? <RouterLink {...props} to={pathname} href={href}>{content}</RouterLink>
    : href.startsWith('/') ? <a {...props} href={href}>{content}</a>
    : <ExternalLink {...props} href={href}>{content}</ExternalLink>
}
