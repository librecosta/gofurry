export const channelDestinations = {
  sites: {
    label: { en: 'Sites', zh: '网站' },
    items: [
      { path: '/sites', label: { en: 'Overview', zh: '概览' } },
      { path: '/sites/directory', label: { en: 'Directory', zh: '网站目录' } },
    ],
  },
  games: {
    label: { en: 'Games', zh: '游戏' },
    items: [
      { path: '/games', label: { en: 'Overview', zh: '概览' } },
      { path: '/games/directory', label: { en: 'Directory', zh: '游戏目录' } },
      { path: '/games/collections', label: { en: 'Collections', zh: '游戏合集' } },
    ],
  },
} as const

export const tool4furryOrigins = { CN: 'https://tool4furry.cn/', INTL: 'https://tool4furry.com/' } as const
