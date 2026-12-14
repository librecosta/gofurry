import type { Icon } from '@phosphor-icons/react'
import { AppStoreLogoIcon } from '@phosphor-icons/react/dist/ssr/AppStoreLogo'
import { ArticleIcon } from '@phosphor-icons/react/dist/ssr/Article'
import { BookOpenIcon } from '@phosphor-icons/react/dist/ssr/BookOpen'
import { ButterflyIcon } from '@phosphor-icons/react/dist/ssr/Butterfly'
import { ChatsIcon } from '@phosphor-icons/react/dist/ssr/Chats'
import { DiscordLogoIcon } from '@phosphor-icons/react/dist/ssr/DiscordLogo'
import { FacebookLogoIcon } from '@phosphor-icons/react/dist/ssr/FacebookLogo'
import { GithubLogoIcon } from '@phosphor-icons/react/dist/ssr/GithubLogo'
import { GitlabLogoIcon } from '@phosphor-icons/react/dist/ssr/GitlabLogo'
import { GlobeIcon } from '@phosphor-icons/react/dist/ssr/Globe'
import { GooglePlayLogoIcon } from '@phosphor-icons/react/dist/ssr/GooglePlayLogo'
import { InstagramLogoIcon } from '@phosphor-icons/react/dist/ssr/InstagramLogo'
import { MastodonLogoIcon } from '@phosphor-icons/react/dist/ssr/MastodonLogo'
import { MatrixLogoIcon } from '@phosphor-icons/react/dist/ssr/MatrixLogo'
import { PatreonLogoIcon } from '@phosphor-icons/react/dist/ssr/PatreonLogo'
import { RedditLogoIcon } from '@phosphor-icons/react/dist/ssr/RedditLogo'
import { SoundcloudLogoIcon } from '@phosphor-icons/react/dist/ssr/SoundcloudLogo'
import { SpotifyLogoIcon } from '@phosphor-icons/react/dist/ssr/SpotifyLogo'
import { SteamLogoIcon } from '@phosphor-icons/react/dist/ssr/SteamLogo'
import { TelegramLogoIcon } from '@phosphor-icons/react/dist/ssr/TelegramLogo'
import { ThreadsLogoIcon } from '@phosphor-icons/react/dist/ssr/ThreadsLogo'
import { TiktokLogoIcon } from '@phosphor-icons/react/dist/ssr/TiktokLogo'
import { TumblrLogoIcon } from '@phosphor-icons/react/dist/ssr/TumblrLogo'
import { TwitchLogoIcon } from '@phosphor-icons/react/dist/ssr/TwitchLogo'
import { WechatLogoIcon } from '@phosphor-icons/react/dist/ssr/WechatLogo'
import { XLogoIcon } from '@phosphor-icons/react/dist/ssr/XLogo'
import { YoutubeLogoIcon } from '@phosphor-icons/react/dist/ssr/YoutubeLogo'

export const linkPlatforms: Record<string, { en: string; zh?: string; icon?: Icon }> = {
  official: { en: 'Official Website', zh: '官方网站', icon: GlobeIcon },
  blog: { en: 'Official Blog', zh: '官方博客', icon: ArticleIcon },
  wiki: { en: 'Official Wiki', zh: '官方百科', icon: BookOpenIcon },
  forum: { en: 'Official Forum', zh: '官方论坛', icon: ChatsIcon },
  qq: { en: 'QQ' },
  wechat: { en: 'WeChat', zh: '微信', icon: WechatLogoIcon },
  discord: { en: 'Discord', icon: DiscordLogoIcon },
  telegram: { en: 'Telegram', icon: TelegramLogoIcon },
  matrix: { en: 'Matrix', icon: MatrixLogoIcon },
  line: { en: 'LINE' },
  x: { en: 'X', icon: XLogoIcon },
  bluesky: { en: 'Bluesky', icon: ButterflyIcon },
  mastodon: { en: 'Mastodon', icon: MastodonLogoIcon },
  facebook: { en: 'Facebook', icon: FacebookLogoIcon },
  instagram: { en: 'Instagram', icon: InstagramLogoIcon },
  threads: { en: 'Threads', icon: ThreadsLogoIcon },
  reddit: { en: 'Reddit', icon: RedditLogoIcon },
  vk: { en: 'VK' },
  tumblr: { en: 'Tumblr', icon: TumblrLogoIcon },
  weibo: { en: 'Weibo', zh: '微博' },
  xiaohongshu: { en: 'Xiaohongshu', zh: '小红书' },
  zhihu: { en: 'Zhihu', zh: '知乎' },
  tieba: { en: 'Baidu Tieba', zh: '百度贴吧' },
  youtube: { en: 'YouTube', icon: YoutubeLogoIcon },
  bilibili: { en: 'Bilibili', zh: '哔哩哔哩' },
  twitch: { en: 'Twitch', icon: TwitchLogoIcon },
  tiktok: { en: 'TikTok', icon: TiktokLogoIcon },
  douyin: { en: 'Douyin', zh: '抖音' },
  kuaishou: { en: 'Kuaishou', zh: '快手' },
  niconico: { en: 'Niconico' },
  netease_music: { en: 'NetEase Cloud Music', zh: '网易云音乐' },
  soundcloud: { en: 'SoundCloud', icon: SoundcloudLogoIcon },
  bandcamp: { en: 'Bandcamp' },
  spotify: { en: 'Spotify', icon: SpotifyLogoIcon },
  afdian: { en: 'Afdian', zh: '爱发电' },
  modian: { en: 'Modian', zh: '摩点' },
  patreon: { en: 'Patreon', icon: PatreonLogoIcon },
  ko_fi: { en: 'Ko-fi' },
  buy_me_a_coffee: { en: 'Buy Me a Coffee' },
  subscribestar: { en: 'SubscribeStar' },
  kickstarter: { en: 'Kickstarter' },
  indiegogo: { en: 'Indiegogo' },
  campfire: { en: 'CAMPFIRE' },
  ci_en: { en: 'Ci-en' },
  fur_affinity: { en: 'Fur Affinity' },
  pixiv: { en: 'Pixiv' },
  deviantart: { en: 'DeviantArt' },
  weasyl: { en: 'Weasyl' },
  inkbunny: { en: 'Inkbunny' },
  artstation: { en: 'ArtStation' },
  newgrounds: { en: 'Newgrounds' },
  booth: { en: 'BOOTH' },
  gumroad: { en: 'Gumroad' },
  fanbox: { en: 'FANBOX' },
  vgen: { en: 'VGen' },
  skeb: { en: 'Skeb' },
  github: { en: 'GitHub', icon: GithubLogoIcon },
  gitlab: { en: 'GitLab', icon: GitlabLogoIcon },
  gitee: { en: 'Gitee', zh: '码云' },
  codeberg: { en: 'Codeberg' },
  steam: { en: 'Steam', icon: SteamLogoIcon },
  itch_io: { en: 'itch.io' },
  epic_games_store: { en: 'Epic Games Store' },
  gog: { en: 'GOG' },
  google_play: { en: 'Google Play', icon: GooglePlayLogoIcon },
  app_store: { en: 'App Store', icon: AppStoreLogoIcon },
  dlsite: { en: 'DLsite' },
  game_jolt: { en: 'Game Jolt' },
  taptap: { en: 'TapTap' },
  steamdb: { en: 'SteamDB' },
  steambase: { en: 'SteamBase' },
  gamalytic: { en: 'Gamalytic' },
  vg_insights: { en: 'VG Insights' },
  playtracker: { en: 'PlayTracker' },
  pcgamingwiki: { en: 'PCGamingWiki' },
  metacritic: { en: 'Metacritic' },
  gamefaqs: { en: 'GameFAQs' },
  igdb: { en: 'IGDB' },
  mobygames: { en: 'MobyGames' },
  heybox: { en: 'Heybox', zh: '小黑盒' },
}
