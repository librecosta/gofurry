import type { PublicGameGallery, PublicGalleryItem, PublicGameMovie, SteamMovieSources } from './profile-data'

const steamDomains = ['steamstatic.com', 'steamcontent.com']
const steamHosts = ['steamcdn-a.akamaihd.net', 'steamuserimages-a.akamaihd.net']
const imageMirrors = ['shared.st.dl.eccdnx.com', 'shared.cdn.steamchina.queniuam.com']
const steamOrigins = [...steamDomains.map(domain => 'https://*.' + domain), ...steamHosts.map(host => 'https://' + host)]
const unsafe = /[\\<>\p{Cc}\p{Cf}]/u
const encoder = new TextEncoder()
const imageExtension = /\.(?:jpe?g|png|webp|avif|gif)$/i
const streamExtension = /\.(?:m3u8|m4s|mp4|ts|aac|m4a|cmfv|cmfa)$/i

// The local Worker also serves the simulated public R2 objects.
const localEdge = import.meta.env?.DEV ? ['http://127.0.0.1:8787'] : []

// A document can navigate between catalog images and Steam video without a reload.
export const mainDocumentMediaPolicy = (gallery: boolean, shared = false) => [
  ['img-src', "'self'", 'data:', 'https:', ...localEdge, ...(shared || (import.meta.env?.DEV && gallery) ? ['blob:'] : [])],
  ['media-src', "'self'", 'blob:', ...steamOrigins, 'https:'],
  ['connect-src', "'self'", ...steamOrigins, 'https:', ...localEdge],
].map(directive => directive.join(' ')).join('; ')

const sourceExtensions = {
  mp4_max: '.mp4', mp4_480: '.mp4', webm_max: '.webm', webm_480: '.webm',
  hls_h264: '.m3u8', dash_h264: '.mpd', dash_av1: '.mpd',
} as const satisfies Record<keyof SteamMovieSources, string>

export function publishedMediaURL(raw: unknown, format: 'image' | 'stream' | (typeof sourceExtensions)[keyof SteamMovieSources] = 'image') {
  if (typeof raw !== 'string' || raw.length > 2048 || encoder.encode(raw).length > 2048 ||
      /[?#\s]/u.test(raw) || unsafe.test(raw)) return undefined
  // Validate the original path before URL can normalize dot segments.
  const parts = /^https:\/\/([a-z0-9.-]+)(?::443)?(\/.+)$/i.exec(raw)
  if (!parts || !raw.startsWith('https://')) return undefined
  const [, authority, path] = parts
  const host = authority.toLowerCase()
  if (host.startsWith('.') || host.includes('..')) return undefined
  if (imageMirrors.includes(host)) {
    if (format !== 'image' || !/^\/(?:store_item_assets\/)?steam\/apps\//.test(path)) return undefined
  } else if (!steamHosts.includes(host) && !steamDomains.some(domain => host.endsWith('.' + domain)) &&
    !(format === 'image' && /\/games\/images\/[a-f0-9]{64}\.webp$/.test(path))) return undefined

  try {
    const segments = path.slice(1).split('/').map(segment => decodeURIComponent(segment))
    if (segments.some(segment => !segment || segment === '.' || segment === '..' ||
      /[/%]/.test(segment) || unsafe.test(segment))) return undefined
    const filename = segments[segments.length - 1]!
    const valid = format === 'image' ? imageExtension.test(filename) : format === 'stream' ? streamExtension.test(filename) :
      filename.toLowerCase().endsWith(format)
    if (!valid) return undefined
    const href = new URL(raw).href
    return href.length <= 2048 ? href : undefined
  } catch {
    return undefined
  }
}

export const artworkFamilies = {
  header: 'store', header_2x: 'store', capsule: 'store', capsule_v5: 'store',
  main_capsule: 'store', main_capsule_2x: 'store', small_capsule: 'store', small_capsule_2x: 'store',
  hero_capsule: 'store', hero_capsule_2x: 'store', background: 'store', background_raw: 'store',
  page_background: 'store', page_background_raw: 'store', community_icon: 'community',
  library_capsule: 'library', library_capsule_2x: 'library', library_hero: 'library', library_hero_2x: 'library',
  library_logo: 'library', library_logo_2x: 'library',
} as const

function mediaID(value: unknown, allowZero: boolean): value is string {
  return typeof value === 'string' && /^(?:0|[1-9]\d{0,19})$/.test(value) &&
    (allowZero || value !== '0') && (value.length < 20 || value <= '18446744073709551615')
}

export function officialMediaURL(raw?: string, extension?: string) {
  if (!raw || encoder.encode(raw).length > 2048 || unsafe.test(raw) || /\s/u.test(raw)) return undefined
  try {
    const url = new URL(raw)
    if (url.protocol === 'https:' && !url.username && !url.password && (!url.port || url.port === '443') &&
      (!extension || url.pathname.toLowerCase().endsWith(extension))) return url.href
  } catch { return undefined }
}

export const editorialMovieID = (value: string) => /^[a-f0-9]{64}$/.test(value)

function selectMovie(movie?: PublicGameMovie): PublicGameMovie | undefined {
  if (!movie || !mediaID(movie.movie_id, false) && !editorialMovieID(movie.movie_id)) return undefined
  const editorial = editorialMovieID(movie.movie_id)
  const sources: SteamMovieSources = {}
  for (const key of Object.keys(sourceExtensions) as (keyof SteamMovieSources)[]) {
    const url = editorial ? officialMediaURL(movie.sources?.[key], sourceExtensions[key]) : publishedMediaURL(movie.sources?.[key], sourceExtensions[key])
    if (url) sources[key] = url
  }
  const name = typeof movie.name === 'string' && encoder.encode(movie.name).length <= 256 && !/[\p{Cc}\p{Cf}]/u.test(movie.name) ? movie.name : ''
  const thumbnail_url = publishedMediaURL(movie.thumbnail_url)
  const watch_url = editorial ? officialMediaURL(movie.watch_url) : undefined
  return name || thumbnail_url || watch_url || Object.keys(sources).length ? { movie_id: movie.movie_id, name, thumbnail_url, watch_url,
    highlight: typeof movie.highlight === 'boolean' ? movie.highlight : undefined, sources } : undefined
}

export const galleryCursor = (value?: string) => typeof value === 'string' && /^(?:NSFW~)?[1-9]\d{0,18}~(?:0|[1-9]\d{0,15})$/.test(value)

export function selectPublishedGallery(value?: PublicGameGallery): PublicGameGallery | undefined {
  if (!value || !['zh', 'en', 'und'].includes(value.locale) || typeof value.fallback !== 'boolean' ||
      !Array.isArray(value.items) || value.items.length > 16 || value.next !== undefined && !galleryCursor(value.next)) return undefined
  function entry(item?: PublicGalleryItem): PublicGalleryItem | undefined {
    if (!item || !Number.isSafeInteger(item.position) || item.position < 0) return undefined
    const thumbnail_url = publishedMediaURL(item.thumbnail_url)
    const full_url = publishedMediaURL(item.full_url)
    const movie = selectMovie(item.movie)
    const role = item.role && (item.role === 'screenshot' || Object.prototype.hasOwnProperty.call(artworkFamilies, item.role)) ? item.role : undefined
    return item.movie ? movie && { position: item.position, thumbnail_url, movie } :
      thumbnail_url || full_url ? { position: item.position, role, thumbnail_url, full_url } : undefined
  }
  const image = (value?: PublicGalleryItem) => value?.position === 0 && !value.movie ? entry(value) : undefined
  const items = value.items.map(entry).filter(item => item !== undefined)
  return { locale: value.locale, fallback: value.fallback, cover: image(value.cover), portrait: image(value.portrait),
    background: image(value.background), items, next: value.next }
}
