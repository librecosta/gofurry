import { directoryFilterCopy } from '../catalog/directory-filter-header'

export const copy = {
  zh: {
    uncategorized: '未分类',
    homeTitle: '网站发现', intro: '从编辑推荐和分类中发现兽圈社区、艺术网站、创作工具与活动。', directory: '网站目录',
    directoryDescription: '按分类和标签查找网站，查看站点介绍与访问入口。', search: '搜索网站', placeholder: '输入站点名称、简介或标签',
    browse: '浏览全部网站', editorial: '编辑精选', recent: '最新收录', trending: '本周热门', topics: '按分类探索',
    random: '随机发现', ranking: '近 7 日', viewAll: '查看全部', shuffle: '换一批', shuffleError: '暂时无法换一批。', noRandom: '暂无可发现的网站。', heatStale: '热度榜暂不可用。', heatWaiting: '热度数据正在积累。', noTrend: '本周暂无符合条件的热门网站。',
    noRecent: '暂无新收录的网站。', visit: '访问网站', visitShort: '访问', newTab: '在新标签页打开', sites: '网站发现',
    ...directoryFilterCopy.zh, categories: '分类', tags: '标签', apply: '应用筛选', cancel: '取消',
    sort: '排序', relevance: '相关程度', published_desc: '最新收录', heat_7d: '本周热度', name_asc: '站点名称',
    fallback: '热度暂不可用，当前按最新收录排序。', loading: '加载中…', retry: '重试', clearSearch: '清除搜索', close: '关闭',
    empty: '没有符合条件的网站。', emptyHint: '试试其他关键词或减少筛选条件。', unavailable: '暂时无法加载网站。',
    invalid: '无法应用这些筛选条件。', stale: '目录已更新。刷新结果后可继续浏览。', pageError: '暂时无法加载更多网站。',
    refresh: '刷新结果', results: (n: number) => `${n.toLocaleString('zh-CN')} 个网站`, remove: (label: string) => `移除${label}`,
    filterHint: '同一组条件中匹配任一项即可，不同组条件需同时满足。',
  },
  en: {
    uncategorized: 'Uncategorized',
    homeTitle: 'Discover sites', intro: 'Explore community sites, art, creative tools and events through categories and editor picks.', directory: 'Site directory',
    directoryDescription: 'Find websites by category and tag, then explore their profiles and links.', search: 'Search sites', placeholder: 'Name, description or tag',
    browse: 'Browse all sites', editorial: 'Editor’s picks', recent: 'Recently added', trending: 'Trending', topics: 'Explore by category',
    random: 'Random discovery', ranking: '7 days', viewAll: 'View all', shuffle: 'Shuffle', shuffleError: 'Could not shuffle sites.', noRandom: 'No sites to discover yet.', heatStale: 'Weekly rankings are temporarily unavailable.', heatWaiting: 'Weekly rankings are still gathering activity.', noTrend: 'No sites qualify for this week’s ranking yet.',
    noRecent: 'No new sites have been added yet.', visit: 'Visit website', visitShort: 'Visit', newTab: 'opens in a new tab', sites: 'Discover sites',
    ...directoryFilterCopy.en, categories: 'Categories', tags: 'Tags', apply: 'Apply filters', cancel: 'Cancel',
    sort: 'Sort', relevance: 'Relevance', published_desc: 'Latest added', heat_7d: 'Weekly heat', name_asc: 'Site name',
    fallback: 'Weekly heat is unavailable. Showing the latest additions first.', loading: 'Loading…', retry: 'Retry', clearSearch: 'Clear search', close: 'Close',
    empty: 'No sites match these filters.', emptyHint: 'Try a different keyword or fewer filters.', unavailable: 'Sites are temporarily unavailable.',
    invalid: 'These filters could not be applied.', stale: 'The directory has changed. Refresh results to continue.', pageError: 'More sites could not be loaded.',
    refresh: 'Refresh results', results: (n: number) => `${n.toLocaleString('en')} ${n === 1 ? 'site' : 'sites'}`, remove: (label: string) => `Remove ${label}`,
    filterHint: 'Match any option in a group. A site must match each selected group.',
  },
}

export const categories = {
  community: { zh: '社区交流', en: 'Communities' },
  gallery: { zh: '作品展示', en: 'Art & Galleries' },
  literature: { zh: '文学阅读', en: 'Literature' },
  resources: { zh: '工具资源', en: 'Tools & Resources' },
  marketplace: { zh: '委托交易', en: 'Commissions & Marketplace' },
  knowledge: { zh: '资讯百科', en: 'News & Knowledge' },
  gaming: { zh: '游戏互动', en: 'Games & Interactive' },
  events: { zh: '活动组织', en: 'Events & Organizations' },
}
