import { withCampaign } from '../catalog/campaign'
import { notFound, redirect } from '@tanstack/react-router'
import { createServerFn } from '@tanstack/react-start'
import { getRequest, setResponseHeader, setResponseStatus } from '@tanstack/react-start/server'
import { errorHead, websiteMetadata } from '../catalog/metadata'
import { publicOrigin } from '../catalog/public-origin.server'
import { readCatalogAPI } from '../catalog/read-api.server'
import { defaultLocale, type Locale } from '../locale-path'
import { readMainContentPreference, type MainContentPreference } from '../preferences'
import { webConfig } from '../web-config.server'
import { channelYearbookPath, type ChannelReport, type GamesYearbook, type SitesYearbook, type YearbookChannel } from './channel-data'

type Input = { channel: YearbookChannel; locale: Locale; year: number }
type Result = { state: 'missing' } | { state: 'unavailable'; channel: YearbookChannel } | ({ state: 'ready'; origin: string; mode: MainContentPreference } & ChannelReport)
export type ChannelYearbookPage = Exclude<Result, { state: 'missing' }> & { locale: Locale; year: number }

const readChannelYearbook = createServerFn({ method: 'GET' }).validator((input: Input) => {
  if (!input || !['games', 'sites'].includes(input.channel) || !['en', 'zh'].includes(input.locale) ||
      !Number.isInteger(input.year) || input.year < 1 || input.year > new Date().getUTCFullYear()) throw notFound()
  return input
}).handler(async ({ data: { channel, locale, year } }): Promise<Result> => {
  const config = webConfig()
  const mode = readMainContentPreference()
  if (mode === 'NSFW') setResponseHeader('Cache-Control', 'private, no-store')
  try {
    const url = new URL(`/api/v1/${channel}/yearbook`, config.api_origin)
    url.search = new URLSearchParams({ locale, year: String(year).padStart(4, '0') }).toString()
    const response = await readCatalogAPI(url, AbortSignal.any([getRequest().signal, AbortSignal.timeout(4500)]))
    if (!response.ok) {
      await response.body?.cancel()
      if (response.status === 404) {
        setResponseHeader('Cache-Control', 'no-store')
        return { state: 'missing' }
      }
      throw new Error('Channel yearbook unavailable')
    }
    const report = await response.json() as GamesYearbook | SitesYearbook
    if (report.year !== year || !report.years.includes(year) || report.months.length !== 12 || !Number.isFinite(Date.parse(report.cutoff))) {
      throw new Error('Invalid channel yearbook')
    }
    const metadata = { state: 'ready' as const, origin: publicOrigin(), mode }
    return channel === 'games' ? { ...metadata, channel, report: report as GamesYearbook }
      : { ...metadata, channel, report: report as SitesYearbook }
  } catch {
    setResponseHeader('Cache-Control', 'no-store')
    setResponseStatus(503)
    return { state: 'unavailable', channel }
  }
})

export async function loadChannelYearbook(channel: YearbookChannel, params: { language?: string; year?: string },
  pathname: string, signal: AbortSignal, search: string): Promise<ChannelYearbookPage> {
  const { language, year: rawYear } = params
  if (language !== undefined && language !== 'en' && language !== 'zh') throw notFound()
  const current = new Date().getUTCFullYear()
  const year = rawYear === undefined ? current : Number(rawYear)
  if (rawYear !== undefined && (!/^\d{4}$/.test(rawYear) || year < 1 || year > current)) throw notFound()
  const locale = language ?? defaultLocale()
  const path = channelYearbookPath(channel, year, locale)
  if (rawYear === undefined) throw redirect({ href: withCampaign(path, search), statusCode: 302, headers: { 'Cache-Control': 'no-store' } })
  const result = await readChannelYearbook({ data: { channel, locale, year }, signal })
  if (result.state === 'missing') throw notFound()
  if (result.state === 'ready' && pathname !== path) {
    throw redirect({ href: withCampaign(path, search), statusCode: 301, headers: { 'Cache-Control': 'no-store' } })
  }
  return { ...result, locale, year }
}

export function channelYearbookHead(page?: ChannelYearbookPage) {
  if (!page) return {}
  if (page.state !== 'ready') return errorHead(page.locale, page.state)
  const { channel, locale, year, origin, mode } = page
  const zh = locale === 'zh'
  const copy = channel === 'games' ? {
    title: zh ? `${year} 兽圈游戏年鉴 · GoFurry` : `${year} Furry Games Yearbook · GoFurry`,
    description: zh ? `回顾 ${year} 年的游戏作品、月度趋势与游戏分布。` : `Explore games recorded for ${year}, monthly trends and the makeup of the GoFurry game catalog.`,
    keywords: [String(year), zh ? '游戏年鉴' : 'games yearbook'],
  } : {
    title: zh ? `${year} 兽圈网站年鉴 · GoFurry` : `${year} Furry Sites Yearbook · GoFurry`,
    description: zh ? `回顾 ${year} 年 GoFurry 收录的网站、月度趋势与网站分布。` : `Explore sites in the GoFurry catalog for ${year}, with monthly trends and a breakdown of the directory.`,
    keywords: [String(year), zh ? '网站年鉴' : 'sites yearbook'],
  }
  return websiteMetadata({ ...copy, locale, mode, url: new URL(channelYearbookPath(channel, year, locale), origin).href, collection: true })
}

export function channelYearbookHeaders(page?: ChannelYearbookPage): Record<string, string> {
  if (page?.state !== 'ready') return { 'Cache-Control': 'no-store', 'X-Robots-Tag': 'noindex' }
  return {
    'Cache-Control': page.mode === 'NSFW' ? 'private, no-store' : 'public, max-age=0, must-revalidate',
    Vary: 'Cookie',
    ...(page.mode === 'NSFW' ? { 'X-Robots-Tag': 'noindex, follow' } : {}),
  }
}
