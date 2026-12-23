import { externalURL } from '@gofurry/browser/external-url'
import type { Locale } from './i18n'

type Platform = {
  id: string
  name: Record<Locale, string>
  template: string
}

const platform = (id: string, zh: string, en: string, template: string): Platform => ({ id, name: { zh, en }, template })

export const platforms = [
  platform('bing', '必应', 'Bing', 'https://www.bing.com/search?q={kw}'),
  platform('google', 'Google', 'Google', 'https://www.google.com/search?q={kw}'),
  platform('duckduckgo', 'DuckDuckGo', 'DuckDuckGo', 'https://duckduckgo.com/?q={kw}'),
  platform('youtube', 'YouTube', 'YouTube', 'https://www.youtube.com/results?search_query={kw}'),
  platform('x', 'X', 'X', 'https://x.com/search?q={kw}'),
  platform('bluesky', 'Bluesky', 'Bluesky', 'https://bsky.app/search?q={kw}'),
  platform('reddit', 'Reddit', 'Reddit', 'https://www.reddit.com/search/?q={kw}'),
] as const

export function resolvePlatform(id: unknown) {
  return platforms.find(item => item.id === id) ?? platforms[0]
}

export function searchURL(target: Platform, keyword: string) {
  return target.template.replace('{kw}', encodeURIComponent(keyword.trim()))
}

export const address = /^(?:https?:|[a-z][a-z\d+.-]*:\/\/|javascript:|data:|file:|vbscript:|blob:|\/\/)/i
export const loginDraft = 'gofurry.start.login-draft.v1'

export function submitSearch(target: Platform, keyword: string, typed: boolean) {
  const query = keyword.trim()
  if (!query) return
  // Suggestions are always keywords. Only an explicit address navigates directly.
  const url = typed && address.test(query) ? externalURL(query)?.href : searchURL(target, query)
  if (url) window.open(url, '_blank', 'noopener,noreferrer')
}
