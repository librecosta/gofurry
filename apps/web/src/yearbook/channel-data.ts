import type { Locale, Region } from '../locale-path'
import { localizedPath } from '../locale-path'

export type YearbookChannel = 'games' | 'sites'
export type YearbookMonth = { month: number; added: number | null; released: number | null }
type Header = { year: number; years: number[]; cutoff: string; current: boolean; months: YearbookMonth[] }
export type GamesYearbook = Header & {
  metrics: { released: number; added: number; changed_games: number; official_updates: number }
  release_quarters: { quarter: number; games: number }[]
  year_precision_releases: number
  changes: Record<string, number>
  coverage: { player_games: number; player_game_days: number; price_games: number; price_game_days: number }
}
export type SitesYearbook = Header & {
  metrics: { added: number; observed: number; operating_changes: number; technical_changes: number; address_migrations: number; individual_yearbooks: number }
  coverage: { site_days: number; observed_days: number; days: { day: string; sites: number }[] }
}

export type ChannelReport = { channel: 'games'; report: GamesYearbook } | { channel: 'sites'; report: SitesYearbook }

export function channelYearbookPath(channel: YearbookChannel, year: number, locale: Locale, region: Region) {
  return localizedPath(`/${channel}/yearbook/${String(year).padStart(4, '0')}`, locale, region)
}

export const channelYearbookNames = {
  games: { zh: '游戏年鉴', en: 'Games Yearbook' },
  sites: { zh: '网站年鉴', en: 'Sites Yearbook' },
} as const
