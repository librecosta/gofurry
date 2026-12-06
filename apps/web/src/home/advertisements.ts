import { localizedPath, type Locale, type Region } from '../locale-path'
import { advertisementFormats, type AdvertisementCreative, type AdvertisementFormat } from '../main/ui/linked-media'

type HomeAdFormat = 'portrait' | 'compact'

const commercialAds: Partial<Record<HomeAdFormat, AdvertisementCreative>> = {}

export function homepageAdvertisement(format: HomeAdFormat, locale: Locale, region: Region) {
  return { creative: commercialAds[format], fallback: houseAdvertisement(format, locale, region) }
}

export function houseAdvertisement(format: AdvertisementFormat, locale: Locale, region: Region): AdvertisementCreative {
  const { width, height } = advertisementFormats[format]
  const portrait = format === 'portrait'
  const x = portrait ? 72 : 74
  const y = portrait ? 249 : height / 2 - 12
  const message = locale === 'zh' ? '你的个性化浏览器起始页' : 'Your personal start page'
  const motif = portrait ? 'translate(85 434) scale(1.23)' : 'translate(' + (width - height * 1.14) + ' ' + height * .14 + ') scale(.74)'
  const svg = '<svg xmlns="http://www.w3.org/2000/svg" width="' + width + '" height="' + height + '">'
    + '<rect width="100%" height="100%" fill="#36324e"/>'
    + '<circle cx="' + (portrait ? width : width - 42) + '" cy="' + height + '" r="' + height * .63 + '" fill="#574b75"/>'
    + '<g font-family="system-ui,sans-serif" fill="#f9f5ff">'
    + '<text x="' + x + '" y="' + y + '" font-size="' + (portrait ? 72 : 60) + '" font-weight="700">GoFurry Start</text>'
    + '<text x="' + x + '" y="' + (y + (portrait ? 62 : 50)) + '" font-size="' + (portrait ? 36 : 31) + '">' + message + '</text></g>'
    + '<g transform="' + motif + '"><rect width="490" height="305" rx="32" fill="#c3b3dc"/>'
    + '<path fill="#786391" d="M32 67h426v194H32z"/><circle cx="56" cy="34" r="8" fill="#765d94"/>'
    + '<circle cx="84" cy="34" r="8" fill="#765d94"/><circle cx="112" cy="34" r="8" fill="#765d94"/>'
    + '<path fill="#a593c6" d="m32 237 101-61 88 50 91-64 146 75v24H32z"/>'
    + '<rect x="111" y="122" width="268" height="51" rx="25.5" fill="#f6ecff"/>'
    + '<circle cx="138" cy="145" r="7" fill="none" stroke="#765d94" stroke-width="3"/>'
    + '<path d="m143 150 6 6" stroke="#765d94" stroke-width="3" stroke-linecap="round"/></g></svg>'
  return {
    src: 'data:image/svg+xml,' + encodeURIComponent(svg),
    href: localizedPath('/start', locale, region),
    alt: 'GoFurry Start · ' + message,
    loading: 'lazy',
  }
}
