import { localizedPath, type Locale, type Region } from '../locale-path'
import { tool4furryOrigins } from '../main/destinations'
import type { BannerProps } from '../main/ui/linked-media'

const features = [
  {
    destination: '/sites',
    background: '#395765',
    lines: { en: ['Discover the', 'furry web'], zh: ['探索兽圈网站'] },
    motif: '<circle cx="1190" cy="180" r="117" fill="#e7c49d"/>'
      + '<path fill="#63838f" d="M0 626 285 420 547 577 824 390 1150 614 1600 360v550H0z"/>'
      + '<path fill="#2d4552" d="M0 753 338 570l297 125 359-187 311 175 295-135v370H0z"/>',
  },
  {
    destination: '/games',
    background: '#484b75',
    lines: { en: ['Find furry', 'games to play'], zh: ['寻找兽圈游戏'] },
    motif: '<circle cx="1190" cy="180" r="117" fill="#a6a2db"/>'
      + '<path fill="#666590" d="m820 790 245-398h185l320 498H750z"/>'
      + '<path fill="#303457" d="M0 690h410l169-135 252 104 245-108h524v370H0z"/>'
      + '<path stroke="#e4dfeb" stroke-width="14" stroke-linecap="round" d="M1160 180h60m-30-30v60"/>',
  },
  {
    destination: 'tools',
    background: '#35574c',
    lines: { en: ['Tool4Furry', 'Tools for creators'], zh: ['Tool4Furry', '兽圈创作工具'] },
    motif: '<circle cx="1190" cy="180" r="117" fill="#e3ce8e"/>'
      + '<path fill="#53796b" d="m694 900 544-530h184L892 900z"/>'
      + '<path fill="#284a40" d="m1020 900 580-542v542z"/>'
      + '<path fill="#55796c" d="M0 665h450l-90 235H0z"/>',
  },
] as const

export function featuredBanners(locale: Locale, region: Region): BannerProps[] {
  return features.map(feature => ({
    src: artwork(feature, locale, false),
    source: { media: '(max-width: 959px)', srcSet: artwork(feature, locale, true) },
    width: 1600,
    height: 600,
    alt: feature.lines[locale].join(' '),
    href: feature.destination === 'tools' ? tool4furryOrigins[region] : localizedPath(feature.destination, locale, region),
    errorLabel: locale === 'zh' ? '图片暂不可用' : 'Image unavailable',
  }))
}

function artwork(feature: (typeof features)[number], locale: Locale, compact: boolean) {
  const height = compact ? 900 : 600
  const x = compact ? 96 : 178
  const size = compact ? 103 : 88
  const y = compact ? 332 : 243
  const lines = feature.lines[locale].map((line, index) => '<text x="' + x + '" y="' + (y + index * (size + 20)) + '">' + line + '</text>').join('')
  const svg = '<svg xmlns="http://www.w3.org/2000/svg" width="1600" height="' + height + '" viewBox="0 0 1600 ' + height + '">'
    + '<rect width="1600" height="' + height + '" fill="' + feature.background + '"/>'
    + (compact ? '<g transform="translate(0 105)">' + feature.motif + '</g>' : feature.motif)
    + '<g fill="#f8f9f6" font-family="system-ui,sans-serif" font-size="' + size + '" font-weight="700">' + lines + '</g></svg>'
  return 'data:image/svg+xml,' + encodeURIComponent(svg)
}
