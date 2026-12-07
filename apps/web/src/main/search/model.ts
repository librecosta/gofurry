import { criteriaQuery as gameQuery, gamePath } from '../../games/data'
import { localizedPath, type Locale, type Region } from '../../locale-path'
import { directoryHref, emptyCriteria, normalizeKeyword } from '../../navigation/data'
import type { OperatingStatus } from '../../navigation/contracts'

export const searchChannels = ['sites', 'games'] as const
export type SearchChannel = (typeof searchChannels)[number]

export type SearchResult = { href: string; name: string; locale: Locale; detail?: string; image?: string; operatingStatus?: OperatingStatus }
export type SearchGroup = { items: SearchResult[] } | { error: true }
export type CatalogSearch = Record<SearchChannel, SearchGroup>
export type SearchUpdate = { channel: SearchChannel; result: SearchGroup }

export function normalizeSearchQuery(value: unknown) {
  return typeof value === 'string' ? Array.from(value.replace(/[\p{Cc}\uFFFD]/gu, '').trim()).slice(0, 100).join('') : ''
}

export function searchHref(q: string, locale: Locale, region: Region) {
  const path = localizedPath('/search', locale, region)
  return q ? path + '?' + new URLSearchParams({ q }) : path
}

export function channelSearchHref(channel: SearchChannel, q: string, locale: Locale, region: Region) {
  return channel === 'sites'
    ? directoryHref(locale, region, { ...emptyCriteria, q: normalizeKeyword(q), operating_status: 'all' })
    : gamePath('directory', locale, region) + gameQuery({ q })
}

export const searchCopy = {
  en: {
    search: 'Search', placeholder: 'Search sites and games', clear: 'Clear search', title: 'Search results',
    sites: 'Sites', games: 'Games', allSites: 'View all sites', allGames: 'View all games', all: 'View all results',
    loading: 'Searching…', empty: 'No matches', failed: 'Temporarily unavailable', prompt: 'Enter a keyword to search sites and games.',
  },
  zh: {
    search: '搜索', placeholder: '搜索网站和游戏', clear: '清除搜索', title: '搜索结果',
    sites: '网站', games: '游戏', allSites: '查看全部网站', allGames: '查看全部游戏', all: '查看全部结果',
    loading: '正在搜索…', empty: '没有匹配结果', failed: '暂时无法加载', prompt: '输入关键词搜索网站和游戏。',
  },
} as const
