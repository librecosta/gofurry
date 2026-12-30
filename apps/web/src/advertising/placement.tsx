import { houseAdvertisement } from '../home/advertisements'
import type { Locale } from '../locale-path'
import { Advertisement, type AdvertisementFormat } from '../main/ui/linked-media'
import type { Delivery } from './delivery'
import styles from './placement.module.scss'

export function Placement({ items, placement, format, tablet, locale }: {
  items: Delivery[]; placement: string; format: AdvertisementFormat; tablet?: boolean; locale: Locale;
}) {
  if (tablet) return <>
    <div className={styles.tablet}><Placement items={items} placement={placement} format="wide" locale={locale} /></div>
    <div className={styles.phone}><Placement items={items} placement={placement} format="compact" locale={locale} /></div>
  </>
  const creative = items.find(item => item.placement === placement && item.format === format)
  const fallback = houseAdvertisement(format, locale)
  return <Advertisement format={format} locale={locale} fallback={fallback}
    creative={creative?.image && creative.target ? { loading: 'lazy', src: creative.image, alt: creative.title, href: creative.target, still: creative.still, delivery: creative } : undefined} />
}
