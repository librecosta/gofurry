import { useSyncExternalStore } from 'react'
import { houseAdvertisement } from '../home/advertisements'
import type { Locale } from '../locale-path'
import { Advertisement, advertisementFormats, type AdvertisementFormat } from '../main/ui/linked-media'
import type { Delivery } from './delivery'

const tabletQuery = '(min-width: 768px) and (max-width: 1023.98px)'

function subscribeTablet(update: () => void) {
  const query = window.matchMedia(tabletQuery)
  query.addEventListener('change', update)
  return () => query.removeEventListener('change', update)
}
const tabletScreen = () => window.matchMedia(tabletQuery).matches
const serverScreen = () => false
const noSubscription = () => () => {}

export function useWidePlacement(tablet = false) {
  return useSyncExternalStore(tablet ? subscribeTablet : noSubscription, tablet ? tabletScreen : serverScreen, serverScreen)
}

export function Placement({ items, placement, format, tablet, locale }: {
  items: Delivery[]; placement: string; format: AdvertisementFormat; tablet?: boolean; locale: Locale;
}) {
  const wide = useWidePlacement(tablet)
  const size = wide ? 'wide' : format
  const creative = items.find(item => item.placement === placement && item.format === size)
  const fallback = houseAdvertisement(format, locale)
  const source = tablet ? { media: tabletQuery, srcSet: houseAdvertisement('wide', locale).src, ...advertisementFormats.wide } : undefined
  return <Advertisement format={creative ? size : format} locale={locale} fallback={fallback} fallbackSource={source}
    creative={creative?.image && creative.target ? { loading: 'lazy', src: creative.image, alt: creative.title, href: creative.target, still: creative.still, delivery: creative } : undefined} />
}
