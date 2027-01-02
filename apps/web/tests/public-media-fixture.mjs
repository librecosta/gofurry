import { createServer } from 'node:http'

const image = 'https://shared.steamstatic.com/steam/apps/1/'
const video = 'https://video.akamai.steamstatic.com/store_trailers/1/'
const managed = 'https://assets.example.test/games/images/' + 'a'.repeat(64) + '.webp'
const legacy = {
  platform_code: 'steam', external_key: '1', active: true, preferred: true,
  source_url: 'https://store.steampowered.com/app/1/', interaction_key: '00000000-0000-7000-8000-000000000001', quotes: [],
  media: { screenshots: [image + 'legacy.jpg'], movies: [video + 'legacy.mp4'] },
}
const media = {
  version: 2, locale: 'en', fallback: true,
  cover: { asset_type: 'library_capsule', asset_family: 'library', url: image + 'cover.jpg' },
  images: [
    { asset_type: 'library_hero', asset_family: 'library', url: image + 'hero.png' },
    { asset_type: 'library_hero_2x', asset_family: 'library', url: image + 'hero_2x.png' },
    { asset_type: 'library_logo', asset_family: 'library', url: image + 'logo.png' },
    { asset_type: 'community_icon', asset_family: 'community', url: 'https://shared.st.dl.eccdnx.com/steam/apps/1/icon.png' },
  ],
  screenshots: [
    { screenshot_id: '9007199254740995', thumbnail_url: image + 'z-thumb.jpg', full_url: image + 'z-full.jpg' },
    { screenshot_id: '2', thumbnail_url: image + 'bad-thumb.jpg', full_url: image + 'a-full.jpg' },
    { screenshot_id: '0', thumbnail_url: image + 'bad-full.jpg' },
    { screenshot_id: '3', thumbnail_url: image + 'fallback-thumb.jpg', full_url: image + 'bad-full.jpg' },
  ],
  movies: [
    { movie_id: '9007199254740993', name: 'Direct trailer', thumbnail_url: image + 'poster.jpg', highlight: true,
      sources: { mp4_max: video + 'direct.mp4', hls_h264: video + 'fallback.m3u8' } },
    { movie_id: '9007199254740997', name: 'WebM trailer', thumbnail_url: image + 'poster.jpg', sources: { webm_max: video + 'direct.webm' } },
    { movie_id: '3', name: 'DASH trailer', thumbnail_url: image + 'poster.jpg', sources: { dash_h264: video + 'only.mpd' } },
    { movie_id: '4', name: '<em>Poster only</em>', thumbnail_url: image + 'poster.jpg', sources: { hls_h264: video + 'wrong.mp4' } },
  ],
}
const variants = {
  1: { ...media, images: [{ asset_type: 'library_capsule', url: image + 'portrait.png' }, ...media.images] },
  8: { ...media, images: [], movies: [], screenshots: Array.from({ length: 16 }, (_, n) =>
    ({ full_url: image + 'screen-' + n + '.jpg' })) },
  2: undefined,
  3: { version: 2, locale: 'en', fallback: true, images: [], screenshots: [], movies: [] },
  4: { ...media, cover: undefined, images: [], screenshots: [], movies: [
    { movie_id: '8', name: 'HLS trailer', thumbnail_url: image + 'poster.jpg', sources: { hls_h264: video + 'only.m3u8' } },
  ] },
  5: { ...media, cover: undefined, screenshots: [], movies: [] },
  6: { ...media, cover: undefined, images: [], movies: [] },
  7: { locale: 'und', cover: { asset_type: 'image', url: managed }, images: [{ asset_type: 'image', url: managed }], screenshots: [],
    movies: [{ movie_id: 'b'.repeat(64), name: 'Official presentation', watch_url: 'https://video.example.test/watch/7', sources: {} }] },
}

function gallery(published, locale) {
  if (!published) return
  const items = [
    ...published.screenshots.map(s => ({ role: 'screenshot', thumbnail_url: s.thumbnail_url, full_url: s.full_url })),
    ...published.images.map(a => ({ role: a.asset_type, thumbnail_url: a.url, full_url: a.url })),
    ...published.movies.map(movie => ({ movie })),
  ]
  return { locale: published.locale, fallback: published.locale !== 'und' && locale !== published.locale,
    cover: published.cover && { position: 0, role: published.cover.asset_type, full_url: published.cover.url },
    items: items.map((entry, index) => ({ position: index, ...entry })) }
}

createServer((request, response) => {
  const url = new URL(request.url, 'http://localhost')
  const match = /^\/api\/v1\/games\/p00000000000000([1-8])$/.exec(url.pathname)
  response.setHeader('X-GoFurry-Content-Mode', 'SFW')
  response.setHeader('Content-Type', 'application/json')
  if (url.pathname === '/readyz') { response.end('{}'); return }
  if (url.pathname === '/api/v1/announcements' || url.pathname === '/api/v1/catalog/sitemap') {
    const slug = url.searchParams.get('slug')
    const years = [new Date().getUTCFullYear()]
    const publication = {
      slug: 'release', kind: 'announcement', languages: ['zh'], published_at: '2026-01-01T00:00:00Z',
      updated_at: '2026-02-02T00:00:00Z', priority: 'important', category: '维护', tags: ['产品'],
      texts: { zh: { title: '上线公告', summary: '服务范围', seo_description: '维护时间说明',
        html: slug ? '<h2>服务时间</h2><p>公开正文</p>' : undefined } },
    }
    const data = { publisher: { id: 'gofurry', zh: 'GoFurry 官方', en: 'GoFurry Official' },
      items: slug && slug !== publication.slug ? [] : [publication], more: false }
    response.end(JSON.stringify(url.pathname.endsWith('sitemap')
      ? { entries: [], sites_years: years, games_years: years, publications: data } : data))
    return
  }
  if (url.pathname === '/api/v1/games/directory') {
    const games = Array.from({ length: 36 }, (_, i) => ({
      public_id: i === 31 ? 'p000000000000001' : 'p' + String(i + 10).padStart(15, '0'),
      slug: 'gallery', localizations: [{ locale: 'en', name: i === 31 ? 'Published game' : 'Other game ' + i }],
      platforms: [], genres: [], systems: [], editorial_tags: [], release_state: 'unknown', first_published_at: null,
    }))
    const after = url.searchParams.has('after')
    response.end(JSON.stringify({ items: after ? games.slice(32) : games.slice(0, 32), total: games.length,
      genre_options: [], taxonomy: [], after: after ? undefined : 'second' }))
    return
  }
  const story = n => ({
    gid: String(n), app_id: '1', title: 'Announcement ' + n, published_at: '2026-12-01T10:00:00Z',
    url: 'https://store.steampowered.com/news/app/1/view/' + n, summary: 'Development notes '.repeat(12),
  })
  if (url.pathname === '/api/v1/games/p000000000000008/gallery' && url.searchParams.get('after') === '1~15') {
    response.end(JSON.stringify({ locale: 'en', fallback: false, items: [
      { position: 16, movie: media.movies[0] }, { position: 17, role: 'screenshot', full_url: image + 'last.jpg' },
    ] }))
    return
  }
  if (url.pathname === '/api/v1/games/p000000000000008/news' && url.searchParams.get('after') === 'next') {
    response.end(JSON.stringify({ items: [story(6), story(7), story(7), story(8)] }))
    return
  }
  if (!match) {
    response.writeHead(404).end('{}')
    return
  }
  const n = match[1]
  const published = variants[n]
  response.end(JSON.stringify({
    public_id: 'p00000000000000' + n, slug: 'gallery', cover_url: image + 'legacy-cover.jpg',
    localizations: [{ locale: 'zh', name: '正式游戏' }, { locale: 'en', name: 'Published game' }],
    supported_languages: n === '1' ? ['zh-Hans', 'en', 'fr'] : ['de'],
    steam_facts_app_id: n === '1' ? '1' : undefined,
    steam_facts: n === '1' ? { languages: [
      { code: 'zh-Hans', steam_name: 'Simplified Chinese', sort_order: 0, interface: true, subtitles: true, full_audio: false },
      { code: 'en', steam_name: 'English', sort_order: 1 },
    ] } : undefined,
    sources: n <= '3' ? [legacy] : [],
    published_details: n === '1' ? {
      locale: 'en', fallback: url.searchParams.get('locale') !== 'en',
      about_the_game: '<h4>Field report</h4><p>Keep <strong>moving</strong>.</p><ul><li>First item</li></ul><a href="https://example.test/post" rel="noopener noreferrer nofollow" referrerpolicy="no-referrer"><strong>Source notes</strong></a>',
    } : n === '3' ? {
      locale: 'en', fallback: false,
      about_the_game: '<p> <strong> </strong></p><p>&nbsp;<video muted loop controls playsinline width="320" height="180" preload="none"><source src="' + video + 'direct.webm" type="video/webm"></video></p>' +
        '<h4>Trailer</h4><video controls playsinline width="320" height="180" preload="none"><source src="' + video + 'direct.mp4" type="video/mp4"></video>',
    } : undefined,
    official_links: n === '1' ? [{ kind: 'website', url: 'https://example.test/game#start', zh: '游戏官网' }] : [],
    system_requirements: n === '1' ? [{ platform: 'steam', app_id: 1, locale: 'en', market: 'cn', egress_region: 'cn',
      observed_at: '2026-12-01T14:00:00Z', version: 'review', windows: { minimum: '<p>4 GB memory</p>' }, macos: { minimum: '<p>macOS 14</p>' }, linux: { recommended: '<p>Ubuntu</p>' } }] : undefined,
    gallery_presentation: n === '8' ? { ...gallery(published, 'en'), next: '1~15' } : gallery(published, url.searchParams.get('locale')),
    related: [], news: n === '8' ? { items: [1, 2, 3, 4, 5, 6].map(story), after: 'next' } : { items: [] }, news_status: 'available',
  }))
}).listen(17561, '127.0.0.1')
