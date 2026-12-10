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
      { path: '/games', label: { en: 'Overview', zh: '概览' } },
      { path: '/games/directory', label: { en: 'Directory', zh: '游戏目录' } },
      { path: '/games/collections', label: { en: 'Collections', zh: '游戏合集' } },
      { path: '/games/calendar', label: { en: 'Calendar', zh: '游戏日历' } },
      { path: '/games/yearbook', label: { en: 'Yearbook', zh: '游戏年鉴' } },
    ],
  },
} as const

export const footerInformationGroups = [
  { label: { en: 'Information', zh: '信息' }, pages: [
    { path: '/about', label: { en: 'About', zh: '关于我们' } },
    { path: '/advertising', label: { en: 'Advertising', zh: '广告合作' } },
    { path: '/contact', label: { en: 'Contact', zh: '联系我们' } },
  ] },
  { label: { en: 'Legal', zh: '法律' }, pages: [
    { path: '/terms', label: { en: 'Terms of Service', zh: '服务条款' } },
    { path: '/privacy', label: { en: 'Privacy Policy', zh: '隐私政策' } },
    { path: '/legal', label: { en: 'Legal Notice', zh: '法律声明' } },
  ] },
] as const

export const tool4furryOrigins = { CN: 'https://tool4furry.cn/', INTL: 'https://tool4furry.com/' } as const
export const libreCostaOrigins = { CN: 'https://librecosta.cn/', INTL: 'https://librecosta.com/' } as const
