import type { GameCardSummary, Summary } from '../games/data'
import type { Locale } from '../locale-path'
import type { TimelinePrecision } from '../main/ui/timeline-date'

type GameLink = Pick<Summary, 'public_id' | 'slug' | 'localizations'>
export type YearbookWork = GameCardSummary & { genres: string[]; release_window: ReleaseWindow | null }
type ReleaseWindow = { window_start: string; window_end: string; precision: TimelinePrecision }
type Page<T> = { total: number; items: T[]; after?: string }
export const changeCategories = ['release', 'access', 'price', 'platform'] as const
export type ChangeCategory = typeof changeCategories[number]
type ChangeValue = null | boolean | number | {
  final?: number; discount?: number; state?: string; currency?: string
  window_start?: string; exact_date?: string; precision?: TimelinePrecision
}
export type YearbookChange = GameLink & {
  id: string
  category: ChangeCategory
  code: string
  market: string | null
  currency: string | null
  observed_at: string
  previous_observed_at: string | null
  before: ChangeValue
  after: ChangeValue
}
export type Landscape = { games: number; dimensions: Record<'genres' | 'platforms' | 'channels', {
  known: number; items: { code: string; name: string | null; games: number }[]
}> }
export type Rank = GameLink & { value: number; cover?: GameCardSummary['cover'] }
type PlayerRank = Rank & { samples: number; days: number }
export type PlayerMonth = { month: number; started: boolean; games: number | null; samples: number | null; average: number | null }
export type Players = { games: number; samples: number; days: number; months: PlayerMonth[]; peak: PlayerRank[]; average: PlayerRank[] }
export type Updates = (GameLink & { article_id: string; title: string; summary?: string; locale: Locale; published_at: string })[]
export type Attention = { views: number | null; clicks: number | null; view_leaders: Rank[]; click_leaders: Rank[] }

export type YearbookSections = {
  releases: Page<YearbookWork>; discoveries: Page<YearbookWork>; landscape: Landscape; players: Players
  changes: Page<YearbookChange> & { games: number }; updates: Updates; attention: Attention
}
export const yearbookSections = ['releases', 'discoveries', 'landscape', 'players', 'changes', 'updates', 'attention'] as const satisfies (keyof YearbookSections)[]
