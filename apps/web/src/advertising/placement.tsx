import { entityPath } from '../catalog/public-path'
import { displayCopy, mediaURL } from '../games/data'
import { houseAdvertisement } from '../home/advertisements'
import type { Locale, Region } from '../locale-path'
import { Advertisement, type AdvertisementFormat, type BannerProps } from '../main/ui/linked-media'
import type { Delivery } from './delivery'
import styles from './placement.module.scss'

export function Placement({ items, placement, format, tablet, locale, region }: {
  items: Delivery[]; placement: string; format: AdvertisementFormat; tablet?: boolean; locale: Locale; region: Region
}) {
  if (tablet) return <>
    <div className={styles.tablet}><Placement items={items} placement={placement} format="wide" locale={locale} region={region} /></div>
    <div className={styles.phone}><Placement items={items} placement={placement} format="compact" locale={locale} region={region} /></div>
  </>
  const creative = items.find(item => item.placement === placement && item.format === format)
  const fallback = houseAdvertisement(format, locale, region)
  return <Advertisement format={format} locale={locale} fallback={fallback}
    creative={creative?.image && creative.target ? { src: creative.image, alt: creative.title, href: creative.target, still: creative.still, delivery: creative } : undefined} />
}

export function promotedBanner(item: Delivery | undefined, locale: Locale, region: Region): BannerProps | undefined {
  if (!item) return
  const game = item.game
  const src = item.image || mediaURL(game?.background?.full_url) || mediaURL(game?.cover?.full_url)
  const href = item.target || (game && entityPath('games', game.public_id, game.slug, locale, region))
  const alt = item.title || (game && displayCopy(game, locale).name)
  if (!src || !href || !alt) return
  return { src, href, alt, still: item.still, delivery: item, width: 1200, height: 300,
    caption: { title: alt, summary: item.summary || (game && displayCopy(game, locale).summary) },
    sponsoredLabel: locale === 'zh' ? '赞助推广' : 'Sponsored' }
}
