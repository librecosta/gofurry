import type { Locale } from '../locale-path'
import { directoryHref, emptyCriteria, type CategoryCode } from '../navigation/data'
import { categories, copy } from '../navigation/messages'

export function siteBreadcrumbs(locale: Locale, category?: CategoryCode) {
  const items = [{ href: directoryHref(locale), label: copy[locale].directory, internal: true }]
  if (category) items.push({
    href: directoryHref(locale, { ...emptyCriteria, category: [category] }),
    label: categories[category][locale], internal: true,
  })
  return items
}

export const siteProfileCopy = {
  zh: {
    breadcrumb: '当前位置', about: '关于网站', information: '站点信息', primary: '主分类', secondary: '次分类', added: '首次收录',
    alternates: '备用地址', statistics: '站点统计', popularity: '热度指数', views: '累计详情浏览', clicks: '累计外链点击', days: '近 7 日',
    statisticsScope: '仅统计 GoFurry 内的有效互动。',
    related: '相关网站', technology: '技术概览', http: 'HTTP 响应', tls: 'TLS 验证', verified: '观测时验证通过',
    detected: '识别到的技术', passive: '被动观测', source: '观测来源', observed: '最近观测', firstObserved: '首次记录', historical: '历史观测',
    technologyName: '技术', category: '类型', confidence: '置信度', high: '高', medium: '中', unknown: '未记录',
    technologyCategories: { cms: 'CMS', community: '社区软件', framework: 'Web 框架', edge_hosting: '边缘网络与托管', server: '服务器' },
    yearbooks: '站点年鉴', year: (year: number) => `${year} 年站点年鉴`,
    untranslated: '此页面暂无中文译文，以下为现有资料。', unavailable: '站点资料暂时无法加载。',
  },
  en: {
    breadcrumb: 'Breadcrumb', about: 'About this site', information: 'Site information', primary: 'Primary category', secondary: 'Secondary categories', added: 'First added',
    alternates: 'Alternate addresses', statistics: 'Site statistics', popularity: 'Popularity', views: 'Total profile views', clicks: 'Total website clicks', days: 'Past 7 days',
    statisticsScope: 'Counts reflect qualifying activity on GoFurry.',
    related: 'Related sites', technology: 'Technology overview', http: 'HTTP response', tls: 'TLS verification', verified: 'Verified at observation',
    detected: 'Detected technologies', passive: 'Passive observation', source: 'Observation source', observed: 'Last observed', firstObserved: 'First recorded', historical: 'Historical observation',
    technologyName: 'Technology', category: 'Category', confidence: 'Confidence', high: 'High', medium: 'Medium', unknown: 'Not recorded',
    technologyCategories: { cms: 'CMS', community: 'Community software', framework: 'Web framework', edge_hosting: 'Edge & hosting', server: 'Server' },
    yearbooks: 'Site yearbooks', year: (year: number) => `${year} Site Yearbook`,
    untranslated: 'An English translation is unavailable. The available profile is shown below.', unavailable: 'This site profile is temporarily unavailable.',
  },
}
