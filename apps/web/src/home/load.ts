import { createServerFn } from '@tanstack/react-start'
import { getRequest } from '@tanstack/react-start/server'
import { pageContext } from '../catalog/public-origin.server'
import type { Locale } from '../locale-path'
import { readHomepageEditorial } from './editorial.server'

export const homeTitle = {
  en: 'GoFurry - Discover Furry Websites, Communities & Games',
  zh: 'GoFurry - 兽人网站导航、社区发现与游戏资讯',
}

export type HomepageContent = Awaited<ReturnType<typeof readHomepage>>

export const readHomepage = createServerFn({ method: 'GET' }).validator((locale: Locale) => {
  if (locale !== 'en' && locale !== 'zh') throw new Error('Invalid homepage locale')
  return locale
}).handler(async ({ data: locale }) => {
  const signal = getRequest().signal
  const editorial = await readHomepageEditorial(locale, signal).catch(() => undefined)
  return { ...pageContext(), date: Date.now(), editorial }
})
