import { isPublicID } from '../catalog/public-path'
import { datedTimelinePhases, editorialCode, publicSlug, undatedTimelinePhases, type Collection, type CollectionList, type CollectionPreviewGame, type CollectionSummary, type Directory, type EditorialLabel, type Game, type GameCardData, type GameTimeline, type List, type Summary } from './data'
import { publishedMediaURL } from './published-media'

export function record(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === 'object' && !Array.isArray(value)
}

export function summary(value: unknown): value is Summary {
  return record(value) && typeof value.public_id === 'string' && isPublicID(value.public_id) &&
    typeof value.slug === 'string' && value.slug.length <= 80 && publicSlug.test(value.slug) &&
    Array.isArray(value.localizations) && value.localizations.length > 0 && value.localizations.length <= 2 &&
    value.localizations.every(item => record(item) && (item.locale === 'en' || item.locale === 'zh') &&
      typeof item.name === 'string' && item.name.length > 0 && (item.summary === undefined || typeof item.summary === 'string'))
}

export function editorialLabel(value: unknown): value is EditorialLabel {
  return record(value) && typeof value.code === 'string' && editorialCode(value.code) &&
    typeof value.name === 'string' && value.name.length > 0
}

export function gameCard(value: unknown): value is GameCardData {
  return summary(value) && 'editorial_tags' in value && Array.isArray(value.editorial_tags) &&
    value.editorial_tags.length <= 3 && value.editorial_tags.every(editorialLabel) &&
    'platforms' in value && Array.isArray(value.platforms) &&
    value.platforms.every(source => record(source) && typeof source.platform_code === 'string') &&
    'genres' in value && Array.isArray(value.genres) && value.genres.every(code => typeof code === 'string') &&
    'systems' in value && Array.isArray(value.systems) && value.systems.every(code => typeof code === 'string')
}

export function game(value: unknown): value is Game {
  return gameCard(value) && 'release_state' in value &&
    ['released','upcoming','unknown'].some(phase => phase === value.release_state) &&
    (!('timeline' in value) || gameTimeline(value.timeline))
}

function utcDay(value: unknown): value is string {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false
  const date = new Date(value + 'T00:00:00Z')
  return Number.isFinite(date.valueOf()) && date.toISOString().startsWith(value)
}

function gameTimeline(value: unknown): value is GameTimeline {
  if (!record(value)) return false
  if (undatedTimelinePhases.some(phase => phase === value.phase)) return value.chronology === undefined
  const date = value.chronology
  return datedTimelinePhases.some(phase => phase === value.phase) && record(date) &&
    (value.phase === 'released' ? date.source === 'release' || date.source === 'early_access' : date.source === 'planned_release') &&
    ['day', 'month', 'quarter', 'year'].some(precision => precision === date.precision) &&
    utcDay(date.window_start) && utcDay(date.window_end) && date.window_start <= date.window_end &&
    (date.precision !== 'day' || date.window_start === date.window_end) &&
    (date.inferred === undefined || typeof date.inferred === 'boolean')
}

export function list<T>(value: unknown, isItem: (candidate: unknown) => candidate is T): value is List<T> {
  return record(value) && Array.isArray(value.items) && value.items.length <= 48 && value.items.every(isItem) &&
    (value.after === undefined || (typeof value.after === 'string' && /^[A-Za-z0-9_-]{1,2048}$/.test(value.after)))
}

export function count(value: unknown): value is number {
  return typeof value === 'number' && Number.isSafeInteger(value) && value >= 0
}

function collectionPreview(value: unknown): value is CollectionPreviewGame {
  const image = (media: unknown) => record(media) && !!publishedMediaURL(media.full_url) &&
    (media.thumbnail_url === undefined || !!publishedMediaURL(media.thumbnail_url))
  return record(value) && typeof value.public_id === 'string' && isPublicID(value.public_id) &&
    (value.cover !== undefined || value.portrait !== undefined) &&
    (value.cover === undefined || image(value.cover)) && (value.portrait === undefined || image(value.portrait))
}

function collectionSummary(value: unknown): value is CollectionSummary {
  return summary(value) && 'member_count' in value && count(value.member_count) &&
    (value.first_published_at === null || typeof value.first_published_at === 'string' && Number.isFinite(Date.parse(value.first_published_at))) &&
    'preview_games' in value && Array.isArray(value.preview_games) &&
    value.preview_games.length <= Math.min(3, value.member_count) && value.preview_games.every(collectionPreview) &&
    new Set(value.preview_games.map(game => game.public_id)).size === value.preview_games.length
}

export function decodeCollectionList(value: unknown): CollectionList {
  if (list(value, collectionSummary) && 'total' in value && count(value.total) && value.total >= value.items.length)
    return { ...value, total: value.total }
  throw new Error('Invalid game collections response')
}

export function decodeCollection(value: unknown): Collection {
  if (summary(value) && 'member_count' in value && count(value.member_count) &&
    'members' in value && list(value.members, game) && value.member_count >= value.members.items.length) {
    const detail = { ...value, member_count: value.member_count, members: value.members }
    if (!('as_of_date' in value)) {
      if (value.members.items.every(item => item.timeline === undefined)) return detail
    } else if (utcDay(value.as_of_date) && value.members.items.every(item => item.timeline !== undefined)) {
      return { ...detail, as_of_date: value.as_of_date }
    }
  }
  throw new Error('Invalid game collection response')
}
export function decodeGameDirectory(value: unknown): Directory {
  if (list(value, game) && 'genre_options' in value && Array.isArray(value.genre_options) && value.genre_options.every(editorialLabel) &&
    'total' in value && count(value.total) &&
    'taxonomy' in value && Array.isArray(value.taxonomy) && value.taxonomy.every(group => editorialLabel(group) &&
      'terms' in group && Array.isArray(group.terms) && group.terms.every(editorialLabel))) return value as Directory
  throw new Error('Invalid games directory response')
}
