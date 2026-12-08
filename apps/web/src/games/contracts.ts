import { editorialCode, publicID, publicSlug, type Directory, type EditorialLabel, type Game, type GameCardSummary, type List, type Summary } from './data'

export function record(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === 'object' && !Array.isArray(value)
}

export function summary(value: unknown): value is Summary {
  return record(value) && typeof value.public_id === 'string' && publicID.test(value.public_id) &&
    typeof value.slug === 'string' && value.slug.length <= 80 && publicSlug.test(value.slug) &&
    Array.isArray(value.localizations) && value.localizations.length > 0 && value.localizations.length <= 2 &&
    value.localizations.every(item => record(item) && (item.locale === 'en' || item.locale === 'zh') &&
      typeof item.name === 'string' && item.name.length > 0 && (item.summary === undefined || typeof item.summary === 'string'))
}

export function editorialLabel(value: unknown): value is EditorialLabel {
  return record(value) && typeof value.code === 'string' && editorialCode(value.code) &&
    typeof value.name === 'string' && value.name.length > 0
}

export function gameCardSummary(value: unknown): value is GameCardSummary {
  return summary(value) && 'editorial_tags' in value && Array.isArray(value.editorial_tags) &&
    value.editorial_tags.length <= 3 && value.editorial_tags.every(editorialLabel)
}

export function game(value: unknown): value is Game {
  return gameCardSummary(value) && 'platforms' in value && Array.isArray(value.platforms) && 'genres' in value && Array.isArray(value.genres) &&
    'systems' in value && Array.isArray(value.systems) && 'release_state' in value &&
    ['released','upcoming','unknown'].some(phase => phase === value.release_state)
}

export function list<T>(value: unknown, isItem: (candidate: unknown) => candidate is T): value is List<T> {
  return record(value) && Array.isArray(value.items) && value.items.length <= 48 && value.items.every(isItem) &&
    (value.after === undefined || (typeof value.after === 'string' && /^[A-Za-z0-9_-]{1,2048}$/.test(value.after)))
}

export function decodeGameDirectory(value: unknown): Directory {
  if (list(value, game) && 'genre_options' in value && Array.isArray(value.genre_options) && value.genre_options.every(editorialLabel) &&
    'total' in value && typeof value.total === 'number' && Number.isSafeInteger(value.total) && value.total >= 0 &&
    'taxonomy' in value && Array.isArray(value.taxonomy) && value.taxonomy.every(group => editorialLabel(group) &&
      'terms' in group && Array.isArray(group.terms) && group.terms.every(editorialLabel))) return value as Directory
  throw new Error('Invalid games directory response')
}
