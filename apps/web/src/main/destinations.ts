import { BookOpenIcon } from '@phosphor-icons/react/dist/ssr/BookOpen'
import { CalendarDotsIcon } from '@phosphor-icons/react/dist/ssr/CalendarDots'
import { CompassIcon } from '@phosphor-icons/react/dist/ssr/Compass'
import { ListBulletsIcon } from '@phosphor-icons/react/dist/ssr/ListBullets'
import { RankingIcon } from '@phosphor-icons/react/dist/ssr/Ranking'
import { StackIcon } from '@phosphor-icons/react/dist/ssr/Stack'

export const channelDestinations = {
  sites: {
    label: { en: 'Sites', zh: '网站' },
    items: [
      { path: '/sites', label: { en: 'Overview', zh: '概览' } },
      { path: '/sites/directory', label: { en: 'Directory', zh: '网站目录' } },
      { path: '/sites/yearbook', label: { en: 'Yearbook', zh: '网站年鉴' } },
    ],
  },
  games: {
    label: { en: 'Games', zh: '游戏' },
    items: [
      { path: '/games', label: { en: 'Overview', zh: '概览' }, icon: CompassIcon,
        menuLabel: { en: 'Overview', zh: '游戏概览' },
        description: { en: 'Explore featured games and new releases', zh: '发现精选游戏与新作' } },
      { path: '/games/directory', label: { en: 'Directory', zh: '游戏目录' }, icon: ListBulletsIcon,
        menuLabel: { en: 'Game directory', zh: '游戏目录' },
        description: { en: 'Find games by genre and platform', zh: '按类型和平台查找游戏' } },
      { path: '/games/rankings', label: { en: 'Rankings', zh: '排行' }, icon: RankingIcon,
        menuLabel: { en: 'Game rankings', zh: '游戏排行' },
        description: { en: 'Explore popular games, discounts and trends', zh: '探索热门、折扣与趋势榜单' } },
      { path: '/games/collections', label: { en: 'Collections', zh: '游戏合集' }, icon: StackIcon,
        description: { en: 'Browse curated groups of games', zh: '浏览编辑精选的游戏合集' } },
      { path: '/games/calendar', label: { en: 'Calendar', zh: '游戏日历' }, icon: CalendarDotsIcon,
        description: { en: 'See game releases and upcoming events', zh: '查看发行安排及活动' } },
      { path: '/games/yearbook', label: { en: 'Yearbook', zh: '游戏年鉴' }, icon: BookOpenIcon,
        menuLabel: { en: 'Games Yearbook', zh: '游戏年鉴' },
        description: { en: 'Review annual releases and listings', zh: '回顾年度发行与收录' } },
    ],
  },
} as const

export const footerInformationGroups = [
  { label: { en: 'Information', zh: '信息' }, pages: [
    { path: '/about', label: { en: 'About', zh: '关于我们' } },
    { path: '/announcements', label: { en: 'Announcements', zh: '官方公告' } },
    { path: '/support', label: { en: 'Help & feedback', zh: '帮助与反馈' } },
    { path: '/contact', label: { en: 'Contact', zh: '联系我们' } },
  ] },
  { label: { en: 'Legal', zh: '法律' }, pages: [
    { path: '/terms', label: { en: 'Terms of Service', zh: '服务条款' } },
    { path: '/privacy', label: { en: 'Privacy Policy', zh: '隐私政策' } },
    { path: '/legal', label: { en: 'Legal Notice', zh: '法律声明' } },
  ] },
] as const
