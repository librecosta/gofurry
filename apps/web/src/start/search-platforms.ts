import type { ContentPreference } from './preferences'
import type { Locale } from '../locale-path'

export const categories = ['search', 'furry', 'games', 'art', 'novel'] as const
export type Category = typeof categories[number]
export type Platform = {
  id: string
  name: Record<Locale, string>
  category: Category
  nsfw?: true
  template: string
}

const platform = (id: string, category: Category, zh: string, en: string, template: string, nsfw?: true): Platform => ({ id, category, name: { zh, en }, template, ...(nsfw ? { nsfw } : {}) })

// The Start search catalog. Locale changes labels, not membership.
// External destinations own their content; link visibility is not content filtering.
export const platforms: readonly Platform[] = [
  platform('bing', 'search', '必应', 'Bing', 'https://www.bing.com/search?adlt=strict&q={kw}'),
  platform('google', 'search', 'Google', 'Google', 'https://www.google.com/search?safe=active&q={kw}'),
  platform('duckduckgo', 'search', 'DuckDuckGo', 'DuckDuckGo', 'https://duckduckgo.com/?kp=1&q={kw}'),
  platform('youtube', 'search', 'YouTube', 'YouTube', 'https://www.youtube.com/results?search_query={kw}'),
  platform('x', 'search', 'X', 'X', 'https://x.com/search?q={kw}'),
  platform('bluesky', 'search', 'Bluesky', 'Bluesky', 'https://bsky.app/search?q={kw}'),
  platform('reddit', 'search', 'Reddit', 'Reddit', 'https://www.reddit.com/search/?q={kw}'),

  platform('wikifur', 'furry', '兽维基', 'WikiFur', 'https://{locale}.wikifur.com/wiki/{kw}'),
  platform('furaffinity', 'furry', 'FurAffinity', 'FurAffinity', 'https://www.furaffinity.net/search/?q={kw}'),
  platform('e621', 'furry', 'e621', 'e621', 'https://e621.net/posts?tags={kw}', true),
  platform('yiffparty', 'furry', 'YiffParty', 'YiffParty', 'https://yiff-party.com/search/?q={kw}', true),
  platform('wilddream', 'furry', 'WildDream', 'WildDream', 'https://www.wilddream.net/Art/index/index?keyword={kw}'),
  platform('furrynovel', 'furry', '兽人控小说站', 'FurryNovel', 'https://furrynovel.com/zh/search?keyword={kw}'),
  platform('linpx', 'furry', 'Linpx', 'Linpx', 'https://linpx.ink/search?word={kw}'),

  platform('steam', 'games', 'Steam', 'Steam', 'https://store.steampowered.com/search?term={kw}'),
  platform('itchio', 'games', 'itch.io', 'itch.io', 'https://itch.io/search?q={kw}'),
  platform('epic', 'games', 'Epic Games', 'Epic Games', 'https://store.epicgames.com/browse?q={kw}'),
  platform('roblox', 'games', 'Roblox', 'Roblox', 'https://www.roblox.com/discover/?Keyword={kw}'),
  platform('gog', 'games', 'GOG', 'GOG', 'https://www.gog.com/en/games?query={kw}'),
  platform('gamejolt', 'games', 'Game Jolt', 'Game Jolt', 'https://gamejolt.com/search?q={kw}'),

  platform('pixiv', 'art', 'Pixiv', 'Pixiv', 'https://www.pixiv.net/tags/{kw}'),
  platform('deviantart', 'art', 'DeviantArt', 'DeviantArt', 'https://www.deviantart.com/search?q={kw}'),
  platform('artstation', 'art', 'ArtStation', 'ArtStation', 'https://www.artstation.com/search?query={kw}'),
  platform('pinterest', 'art', 'Pinterest', 'Pinterest', 'https://www.pinterest.com/search/pins/?q={kw}'),
  platform('zcool', 'art', '站酷', 'ZCOOL', 'https://www.zcool.com.cn/search/content?word={kw}'),
  platform('booth', 'art', 'BOOTH', 'BOOTH', 'https://booth.pm/ja/search/{kw}'),
  platform('sketchfab', 'art', 'Sketchfab', 'Sketchfab', 'https://sketchfab.com/search?q={kw}&type=models'),

  platform('wattpad', 'novel', 'Wattpad', 'Wattpad', 'https://www.wattpad.com/search/{kw}'),
  platform('royalroad', 'novel', 'Royal Road', 'Royal Road', 'https://www.royalroad.com/fictions/search?title={kw}'),
  platform('ao3', 'novel', 'AO3', 'AO3', 'https://archiveofourown.org/works/search?work_search%5Bquery%5D={kw}'),
  platform('webnovel', 'novel', 'WebNovel', 'WebNovel', 'https://www.webnovel.com/search?keywords={kw}'),
  platform('scribblehub', 'novel', 'Scribble Hub', 'Scribble Hub', 'https://www.scribblehub.com/series-finder/?sf=1&sh={kw}'),
  platform('fanfiction', 'novel', 'FanFiction.net', 'FanFiction.net', 'https://www.fanfiction.net/search/?keywords={kw}&ready=1&type=story'),
]

export function availablePlatforms(content: ContentPreference, showFurry: boolean) {
  return platforms.filter(item => (showFurry || item.category !== 'furry') && (!item.nsfw || content === 'NSFW'))
}

export function resolveSelection(available: readonly Platform[], category: Category, id: string) {
  const current = available.filter(item => item.category === category)
  const choices = current.length ? current : available.filter(item => item.category === 'search')
  // The catalog includes Bing; fail loudly for a broken static catalog.
  const target = choices.find(item => item.id === id) ?? choices[0]
  if (!target) throw new Error('Search catalog requires a default platform')
  return { category: target.category, target, choices }
}

export function searchURL(target: Platform, keyword: string, locale: Locale) {
  const query = keyword.trim()
  return target.template.replace('{locale}', locale).replace('{kw}', encodeURIComponent(query))
}
