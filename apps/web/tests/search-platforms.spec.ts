import { test, expect } from '@playwright/test'
import { platforms, resolvePlatform, searchURL } from '../../start/src/search-platforms'

test('catalog: one ordered set of localized labels, with a stable default', () => {
  const names = ['Google', 'DuckDuckGo', 'YouTube', 'X', 'Bluesky', 'Reddit']
  expect(platforms.map(p => p.name.en)).toEqual(['Bing', ...names])
  expect(platforms.map(p => p.name.zh)).toEqual(['必应', ...names])
  expect(new Set(platforms.map(p => p.id)).size).toBe(7)
  for (const p of platforms) expect(resolvePlatform(p.id)).toBe(p)
  for (const id of [undefined, null, 'removed', 'constructor']) expect(resolvePlatform(id)).toBe(platforms[0])
})

test('catalog: encode only the keyword and leave engine settings alone', () => {
  const targets = [
    'https://www.bing.com/search?q=', 'https://www.google.com/search?q=', 'https://duckduckgo.com/?q=',
    'https://www.youtube.com/results?search_query=', 'https://x.com/search?q=',
    'https://bsky.app/search?q=', 'https://www.reddit.com/search/?q=',
  ]
  for (const keyword of ['  兽人 fox 🦊  ', '100% + &#?', 'https://evil.example/?next=x&injected=1#fragment']) {
    expect(platforms.map(p => searchURL(p, keyword))).toEqual(targets.map(base => base + encodeURIComponent(keyword.trim())))
  }
})
