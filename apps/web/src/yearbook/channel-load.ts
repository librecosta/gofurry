import { notFound, redirect } from '@tanstack/react-router'
import { createServerFn } from '@tanstack/react-start'
import { getRequest, setResponseHeader, setResponseStatus } from '@tanstack/react-start/server'
import { publicOrigin } from '../catalog/public-origin.server'
import { readCatalogAPI } from '../catalog/read-api.server'
import { defaultLocale, type Locale, type Region } from '../locale-path'
import { readMainContentPreference, type MainContentPreference } from '../preferences'
import { webConfig } from '../web-config.server'
import { channelYearbookNames, channelYearbookPath, type ChannelReport, type GamesYearbook, type SitesYearbook, type YearbookChannel } from './channel-data'

type Input = { channel: YearbookChannel; locale: Locale; year: number }
type Result = { state: 'missing' } | { state: 'unavailable'; channel: YearbookChannel } | ({ state: 'ready'; origin: string; mode: MainContentPreference } & ChannelReport)
export type ChannelYearbookPage = Exclude<Result, { state: 'missing' }> & { locale: Locale; region: Region; year: number }

const readChannelYearbook = createServerFn({ method: 'GET' }).validator((input: Input) => {
  if (!input || !['games', 'sites'].includes(input.channel) || !['en', 'zh'].includes(input.locale) ||
      !Number.isInteger(input.year) || input.year < 1 || input.year > new Date().getUTCFullYear()) throw notFound()
  return input
}).handler(async ({ data: { channel, locale, year } }): Promise<Result> => {
  const config = webConfig()
  const mode = readMainContentPreference(config.region)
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
  pathname: string, region: Region, signal: AbortSignal): Promise<ChannelYearbookPage> {
  const { language, year: rawYear } = params
  if (language !== undefined && language !== 'en' && language !== 'zh') throw notFound()
  const current = new Date().getUTCFullYear()
  const year = rawYear === undefined ? current : Number(rawYear)
  if (rawYear !== undefined && (!/^\d{4}$/.test(rawYear) || year < 1 || year > current)) throw notFound()
  const locale = language ?? defaultLocale(region)
  const path = channelYearbookPath(channel, year, locale, region)
  if (rawYear === undefined) throw redirect({ href: path, statusCode: 302, headers: { 'Cache-Control': 'no-store' } })
  const result = await readChannelYearbook({ data: { channel, locale, year }, signal })
  if (result.state === 'missing') throw notFound()
  if (result.state === 'ready' && pathname !== path) {
    throw redirect({ href: path, statusCode: 301, headers: { 'Cache-Control': 'no-store' } })
  }
  return { ...result, locale, region, year }
}

export function channelYearbookHead(page?: ChannelYearbookPage) {
  if (page?.state !== 'ready') return { meta: [{ name: 'robots', content: 'noindex' }] }
  const { channel, locale, region, year, origin } = page
  const url = (language: Locale) => new URL(channelYearbookPath(channel, year, language, region), origin).href
  return {
    meta: [{ title: `${year} ${channelYearbookNames[channel][locale]} · GoFurry` },
      { name: 'description', content: locale === 'zh' ? 'GoFurry 公开目录的年度回顾。' : 'An annual review of the GoFurry public catalog.' },
      ...(page.mode === 'NSFW' ? [{ name: 'robots', content: 'noindex, follow' }] : [])],
    links: [{ rel: 'canonical', href: url(locale) }, ...(['zh', 'en'] as const).map(hrefLang => ({
      rel: 'alternate', hrefLang, href: url(hrefLang),
    }))],
  }
}

export function channelYearbookHeaders(page?: ChannelYearbookPage): Record<string, string> {
  if (page?.state !== 'ready') return { 'Cache-Control': 'no-store', 'X-Robots-Tag': 'noindex' }
  return {
    'Cache-Control': page.mode === 'NSFW' ? 'private, no-store' : 'public, max-age=0, must-revalidate',
    ...(page.region === 'INTL' ? { Vary: 'Cookie' } : {}),
    ...(page.mode === 'NSFW' ? { 'X-Robots-Tag': 'noindex, follow' } : {}),
  }
}
