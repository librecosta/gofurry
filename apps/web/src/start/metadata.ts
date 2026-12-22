import { websiteMetadata } from '../catalog/metadata'
import { localizedPath, type Locale } from '../locale-path'
import { startFontPreloads } from './font-preloads'

export function startHead(locale: Locale, origin: string) {
  const zh = locale === 'zh'
  const head = websiteMetadata({
    locale, url: new URL(localizedPath('/start', locale), origin).href,
    title: zh ? 'GoFurry Start - 兽圈浏览器起始页与搜索' : 'GoFurry Start - Furry Start Page & Search',
    description: zh ? '可自定义的兽圈浏览器起始页，提供网页搜索、快捷链接、精选壁纸、天气与日常实用工具。'
      : 'A customizable furry start page with web search, quick links, wallpapers, weather and everyday tools.',
    keywords: zh ? ['GoFurry Start', '兽圈起始页', '网页搜索'] : ['GoFurry Start', 'furry start page', 'web search'],
  })
  return { ...head, links: [...startFontPreloads(locale), ...head.links] }
}
