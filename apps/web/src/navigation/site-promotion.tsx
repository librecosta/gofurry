import { useState } from 'react'
import { ArrowRightIcon } from '@phosphor-icons/react/dist/ssr/ArrowRight'
import { adClick, useAdDelivery, useAdExposure, type Delivery } from '../advertising/delivery'
import { useWidePlacement } from '../advertising/placement'
import { ExternalLink, sponsoredRel } from '../external-links'
import { externalURL } from '../external-url'
import { startIllustration, startMessage } from '../home/advertisements'
import { localizedPath, type Locale } from '../locale-path'
import styles from './site-promotion.module.scss'

type Placement = 'sites.overview' | 'sites.directory' | 'sites.profile' | 'sites.yearbook' | 'games.directory'

export function SitePromotion({ locale, placement }: { locale: Locale; placement: Placement }) {
  return useSitePromotion(locale, placement)
}

export function useSitePromotion(locale: Locale, placement: Placement) {
  const items = useAdDelivery(locale, placement)
  const format = useWidePlacement(placement !== 'sites.overview') ? 'wide' : 'compact'
  const ad = items.find(item => item.placement === placement && item.format === format)
  return <PromotionStrip ad={ad} locale={locale} />
}

export function PromotionStrip({ ad, locale }: { ad?: Delivery; locale: Locale }) {
  const [element, setElement] = useState<HTMLAnchorElement | null>(null)
  const [loaded, setLoaded] = useState<string>()
  const [failed, setFailed] = useState<string>()
  const image = ad ? ad.image : startIllustration
  useAdExposure(ad, element, !!image && loaded === image)
  if (!image || image === failed || (ad && (!ad.title || !ad.target || !externalURL(ad.target)))) return null

  const zh = locale === 'zh'
  const title = ad?.title ?? 'GoFurry Start'
  const summary = ad ? ad.summary : startMessage[locale]
  const label = ad ? (zh ? '广告' : 'Ad') : (zh ? '推广' : 'Promotion')
  const content = <>
    <picture>
      {ad?.still && <source media="(prefers-reduced-motion: reduce)" srcSet={ad.still} />}
      <img key={image} src={image} alt="" loading="lazy" onLoad={() => setLoaded(image)} onError={() => setFailed(image)} />
    </picture>
    <span className={styles.copy}>
      <span className={styles.heading}><strong>{title}</strong><span className={styles.label}>{label}</span></span>
      {summary && <span className={styles.summary}>{summary}</span>}
    </span>
    <span className={styles.action}>{zh ? '前往' : 'Visit'} <ArrowRightIcon size={16} aria-hidden /></span>
  </>
  return ad && ad.target
    ? <ExternalLink className={styles.strip} data-advertisement ref={setElement} href={ad.target} rel={sponsoredRel}
        onClick={event => adClick(ad, event.button)} onAuxClick={event => adClick(ad, event.button)}>
        {content}
      </ExternalLink>
    : <a className={styles.strip} data-promotion href={localizedPath('/start', locale)}>{content}</a>
}
