import { test, expect } from '@playwright/test'
import { platforms, availablePlatforms, resolveSelection, searchURL, categories } from '../../start/src/search-platforms'

test('catalog: exact membership and order, unique IDs and no removed entries', () => {
  const shared = { games: ['steam', 'itchio', 'epic', 'roblox', 'gog', 'gamejolt'], art: ['pixiv', 'deviantart', 'artstation', 'pinterest', 'zcool', 'booth', 'sketchfab'] }
  const expected = {
    search: ['bing', 'google', 'duckduckgo', 'youtube', 'x', 'bluesky', 'reddit'],
    furry: ['wikifur', 'furaffinity', 'wilddream', 'furrynovel', 'linpx'],
    ...shared,
    novel: ['wattpad', 'royalroad', 'ao3', 'webnovel', 'scribblehub', 'fanfiction'],
  }
  expect(new Set(platforms.map(p => p.id)).size).toBe(platforms.length)
  const catalog = platforms
  expect(catalog).toHaveLength(31)
  for (const category of categories) expect(catalog.filter(p => p.category === category).map(p => p.id)).toEqual(expected[category])
  expect(availablePlatforms(false).some(p => p.category === 'furry')).toBe(false)
})

test('catalog: transitions resolve a valid target and preserve available IDs', () => {
  for (const furry of [true, false]) {
    const visible = availablePlatforms(furry)
    for (const previous of [...platforms, { category: 'search' as const, id: 'obsolete-id' }]) {
      const next = resolveSelection(visible, previous.category, previous.id)
      expect(visible).toContain(next.target)
      expect(next.choices).toContain(next.target)
      if (visible.some(p => p.id === previous.id)) expect(next.target.id).toBe(previous.id)
    }
    expect(resolveSelection(visible, 'search', 'unknown').target.id).toBe('bing')
    expect(resolveSelection(visible, 'furry', 'e621').target.id).toBe(furry ? 'wikifur' : 'bing')
  }
})

test('catalog: authoritative templates preserve only the required query parameters', () => {
  const expected = {
wilddream: 'https://www.wilddream.net/Art/index/index?keyword={kw}', linpx: 'https://linpx.ink/search?word={kw}',
    epic: 'https://store.epicgames.com/browse?q={kw}', gog: 'https://www.gog.com/en/games?query={kw}',
    scribblehub: 'https://www.scribblehub.com/series-finder/?sf=1&sh={kw}',
  }
  for (const query of ['  兽人 小说  ', 'Fox & Dragon? #1/100% + $']) {
    for (const [id, template] of Object.entries(expected)) expect(searchURL(platforms.find(p => p.id === id)!, query, 'zh')).toBe(template.replace('{kw}', encodeURIComponent(query.trim())))
  }
})

test('catalog: HTTPS construction retains an encoded keyword and cannot inject URL credentials, query fields or fragments', () => {
  for (const p of platforms) for (const locale of ['zh', 'en'] as const) for (const keyword of ['兽人 fox 🦊', 'https://evil.example/?next=x&injected=1#fragment']) {
    const value = searchURL(p, keyword, locale), url = new URL(value)
    expect(url.protocol).toBe('https:'); expect(url.username).toBe(''); expect(url.password).toBe(''); expect(url.hash).toBe('')
    expect(url.searchParams.has('injected')).toBe(false)
    expect(value).toContain(encodeURIComponent(keyword))
    expect(value).not.toMatch(/\{(?:kw|locale)\}/)
  }
})
