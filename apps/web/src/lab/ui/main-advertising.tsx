import { useState } from 'react'
import { localizedPath, type Locale } from '../../locale-path'
import { houseAdvertisement } from '../../home/advertisements'
import { featuredBanners } from '../../home/featured-banners'
import { tool4furryOrigins } from '../../main/destinations'
import { BannerCarousel } from '../../main/ui/banner-carousel'
import { SegmentedControl } from '../../main/ui/choices'
import {
  Advertisement, Banner, advertisementFormats, type AdvertisementFormat, type AdvertisementLabelPosition,
} from '../../main/ui/linked-media'
import { usePreferences } from '../../preferences'
import { Specimen } from './main-specimen'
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
  { format: 'portrait', name: 'Portrait', ratio: '4:5' },
  { format: 'compact', name: 'Compact', ratio: '3:1' },
  { format: 'wide', name: 'Wide', ratio: '4:1' },
] as const satisfies readonly { format: AdvertisementFormat; name: string; ratio: string }[]

const usage = `import { Advertisement, Banner } from './main/ui/linked-media'
import { BannerCarousel } from './main/ui/banner-carousel'

<Advertisement
  creative={creative}
  fallback={houseCreative}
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
        </div>
        <div className={styles.ads}>
          {adSamples.map(({ format, name, ratio }) => {
            const { width, height } = advertisementFormats[format]
            return <figure key={format} className={styles.sample} data-format={format}>
              <Advertisement format={format} locale={locale} labelPosition={labelPosition}
                fallback={houseAdvertisement(format, locale, region)} />
              <figcaption><strong>{name}</strong><span>{ratio} · {width} × {height}px</span></figcaption>
            </figure>
          })}
        </div>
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
