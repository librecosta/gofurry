import { useState } from 'react'
import { localizedPath, type Locale } from '../../locale-path'
import { featuredBanners } from '../../home/featured-banners'
import { tool4furryOrigins } from '../../main/destinations'
import { BannerCarousel } from '../../main/ui/banner-carousel'
import { SegmentedControl, Switch } from '../../main/ui/choices'
import {
  Advertisement, Banner, advertisementFormats, type AdvertisementFormat, type AdvertisementLabelPosition,
} from '../../main/ui/linked-media'
import { usePreferences } from '../../preferences'
import { Specimen } from './main-specimen'
import adPortrait from './assets/ad-portrait.svg?no-inline'
import adCompact from './assets/ad-compact.svg?no-inline'
import adWide from './assets/ad-wide.svg?no-inline'
import bannerEditorial from './assets/banner-editorial.svg?no-inline'
import bannerTools from './assets/banner-tools.svg?no-inline'
import styles from './main-advertising.module.scss'

const labelPositions = [
  { value: 'top-left', label: 'Top left' },
  { value: 'top-right', label: 'Top right' },
  { value: 'bottom-left', label: 'Bottom left' },
  { value: 'bottom-right', label: 'Bottom right' },
] as const

const languages = [{ value: 'en', label: 'English' }, { value: 'zh', label: '简体中文' }] as const
const adSamples = [
  { format: 'portrait', name: 'Portrait', ratio: '4:5', src: adPortrait },
  { format: 'compact', name: 'Compact', ratio: '3:1', src: adCompact },
  { format: 'wide', name: 'Wide', ratio: '4:1', src: adWide },
] as const satisfies readonly { format: AdvertisementFormat; name: string; ratio: string; src: string }[]

const usage = `import { Advertisement, Banner } from './main/ui/linked-media'

<Advertisement
  creative={creative}
  format="portrait"
  locale={locale}
  labelPosition="bottom-right"
/>

<Banner src={artwork} alt="Explore GoFurry" href="/about"
  width={1280} height={720} loading="lazy" />

<BannerCarousel items={featuredBanners(locale, region)} locale={locale} />`

export function Advertising() {
  const { region } = usePreferences()
  const [labelPosition, setLabelPosition] = useState<AdvertisementLabelPosition>('bottom-right')
  const [locale, setLocale] = useState<Locale>('en')
  const [showAds, setShowAds] = useState(true)
  const adHref = localizedPath('/advertising', locale, region)

  return <Specimen id="advertising" title="Advertising & banners"
    description="Image links for advertising placements and editorial discovery."
    sources={[['Component source', 'main/ui/linked-media.tsx'], ['Styles', 'main/ui/linked-media.module.scss'],
      ['Carousel source', 'main/ui/banner-carousel.tsx']]} usage={usage}>
    <div className={styles.content}>
      <section className={styles.examples} aria-labelledby="ad-samples-title">
        <h3 id="ad-samples-title">Advertisement</h3>
        <div className={styles.controls}>
          <div className={styles.control}>
            <span>Label position</span>
            <SegmentedControl label="Label position" choices={labelPositions} value={labelPosition} onChange={setLabelPosition} />
          </div>
          <div className={styles.control}>
            <span>Label language</span>
            <SegmentedControl label="Label language" choices={languages} value={locale} onChange={setLocale} />
          </div>
          <Switch label="Show ad creatives" checked={showAds} onCheckedChange={setShowAds} />
        </div>
        <div className={styles.ads} hidden={!showAds}>
          {adSamples.map(({ format, name, ratio, src }) => {
            const { width, height } = advertisementFormats[format]
            return <figure key={format} className={styles.sample} data-format={format}>
              <Advertisement format={format} locale={locale} labelPosition={labelPosition}
                creative={showAds ? { src, alt: 'Furry Makers Fair · Meet the community', href: adHref } : null} />
              <figcaption><strong>{name}</strong><span>{ratio} · {width} × {height}px</span></figcaption>
            </figure>
          })}
        </div>
        {!showAds && <p className={styles.empty} role="status">The ad placements collapse when no creative is available.</p>}
      </section>

      <section className={styles.examples} aria-labelledby="banner-samples-title">
        <h3 id="banner-samples-title">Banner</h3>
        <div className={styles.banners}>
          <figure className={styles.sample}>
            <Banner src={bannerEditorial} alt="Explore the Furry World · About GoFurry" href={localizedPath('/about', 'en', region)}
              width={1280} height={720} />
            <figcaption><strong>Editorial feature</strong><span>16:9</span></figcaption>
          </figure>
          <figure className={styles.sample}>
            <Banner src={bannerTools} alt="Tool4Furry · Tools for the furry community" href={tool4furryOrigins[region]}
              width={1200} height={320} />
            <figcaption><strong>Product recommendation</strong><span>15:4</span></figcaption>
          </figure>
        </div>
      </section>
      <section className={styles.examples} aria-labelledby="carousel-sample-title">
        <h3 id="carousel-sample-title">Banner carousel</h3>
        <BannerCarousel items={featuredBanners(locale, region)} locale={locale} />
      </section>
    </div>
  </Specimen>
}
