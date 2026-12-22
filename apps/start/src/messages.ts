import { useStartPreferences } from './preferences'

const messages = {
  zh: {
    github: '打开 GoFurry GitHub（新标签页）', brand: 'GoFurry 品牌入口', settings: '设置',
    weather: {
      title: '天气', loading: '正在获取天气…', details: '天气详情', unavailable: '天气暂不可用', stale: '缓存天气，暂未获取到更新数据。', fetched: '数据获取于', weatherSource: '天气数据：', provider: '和风天气 / QWeather',
      selectCity: '选择城市', network: '使用网络位置', locate: '定位当前位置', locating: '正在定位…', locationHint: '需位置权限，仅用于匹配附近城市，不保存精确位置。',
      locationDenied: '未获得位置权限，仍可手动搜索城市。', locationTimeout: '定位超时，请重试或手动搜索城市。', locationFailed: '暂时无法定位，请手动搜索城市。', locationUnsupported: '当前浏览器或连接不支持设备定位，请手动搜索城市。', noNearbyCity: '附近未找到合适城市，请手动搜索。',
      citySearch: '搜索城市（中文 / English）', cityResults: '匹配城市', cityLoading: '正在搜索城市…', cityUnavailable: '城市搜索暂不可用', noCities: '未找到匹配城市', citySource: '城市数据来自本地生成的索引，数据源为', back: '返回天气',
    },
    close: '关闭设置', navigation: '站内导航', home: '首页', sites: '导航', games: '游戏',
    languageSetting: '语言', appearance: '外观', colorTheme: '配色主题', system: '跟随系统', light: '浅色', dark: '深色',
    colorThemes: {
      original: '原色', amber: '琥珀', glacier: '冰川', dusk: '暮色', rose: '玫瑰', lagoon: '海湾',
      slate: '岩灰', sand: '沙丘', clay: '陶土', indigo: '靛蓝', pine: '松林', cocoa: '可可',
    },
    pagination: { label: '分页', previous: '上一页', next: '下一页',
      jump: (page: number) => `第 ${page} 页`, status: (page: number, pages: number) => `第 ${page} 页，共 ${pages} 页` },
    browser: '跟随浏览器', retry: '重试', basic: '基础', advanced: '高级', githubLead: '用心打造，开源于 ', githubStop: '。',
    copy: { result: '复制结果', copied: '已复制', failed: '复制失败' },
    material: { label: '视觉材质', frosted: '磨砂玻璃', liquid: '液态玻璃', transparent: '清透玻璃', solid: '纯色卡片' },
    showHomepageEntry: '显示设为主页入口',
    homepagePrompt: {
      entry: '设为主页', title: '设为主页',
      description: '在 Chrome 或 Edge 的设置中找到“启动时”，选择打开指定网页，然后添加以下网址。Firefox 或 Safari 可在主页设置中粘贴网址。',
      copy: '复制网址', manual: '请选择并手动复制网址', close: '关闭',
    },
  },
  en: {
    github: 'Open GoFurry GitHub (new tab)', brand: 'GoFurry brand', settings: 'Settings',
    weather: {
      title: 'Weather', loading: 'Loading weather…', details: 'Weather details', unavailable: 'Weather unavailable', stale: 'Cached weather; updated data is not available yet.', fetched: 'Fetched', weatherSource: 'Weather:', provider: 'QWeather',
      selectCity: 'Choose city', network: 'Use network location', locate: 'Locate current position', locating: 'Locating…', locationHint: 'Location permission matches a nearby city. Precise location is not saved.',
      locationDenied: 'Location permission denied. You can still search for a city.', locationTimeout: 'Location timed out. Retry or search for a city.', locationFailed: 'Location unavailable. Please search for a city.', locationUnsupported: 'Device location is not supported by this browser or connection. Please search for a city.', noNearbyCity: 'No suitable nearby city. Please search manually.',
      citySearch: 'Search cities (中文 / English)', cityResults: 'Matching cities', cityLoading: 'Searching cities…', cityUnavailable: 'City search unavailable', noCities: 'No matching cities', citySource: 'City index generated locally from', back: 'Back to weather',
    },
    close: 'Close settings', navigation: 'Site navigation', home: 'Home', sites: 'Sites', games: 'Games',
    languageSetting: 'Language', appearance: 'Appearance', colorTheme: 'Color Theme', system: 'System', light: 'Light', dark: 'Dark',
    colorThemes: {
      original: 'Original', amber: 'Amber', glacier: 'Glacier', dusk: 'Dusk', rose: 'Rose', lagoon: 'Lagoon',
      slate: 'Slate', sand: 'Sand', clay: 'Clay', indigo: 'Indigo', pine: 'Pine', cocoa: 'Cocoa',
    },
    pagination: { label: 'Pagination', previous: 'Previous', next: 'Next',
      jump: (page: number) => `Page ${page}`, status: (page: number, pages: number) => `Page ${page} of ${pages}` },
    browser: 'Browser default', retry: 'Retry', basic: 'Basic', advanced: 'Advanced', githubLead: 'Made with care. Open source on ', githubStop: '.',
    copy: { result: 'Copy result', copied: 'Copied', failed: 'Could not copy' },
    material: { label: 'Visual material', frosted: 'Frosted Glass', liquid: 'Liquid Glass', transparent: 'Transparent Glass', solid: 'Solid' },
    showHomepageEntry: 'Show Set as homepage shortcut',
    homepagePrompt: {
      entry: 'Set as homepage', title: 'Set as homepage',
      description: 'In Chrome or Edge, open startup settings and add this address as a specific page. In Firefox or Safari, paste it into the homepage setting.',
      copy: 'Copy address', manual: 'Select and copy the address manually', close: 'Close',
    },
  },
}

export function useStartMessages() { return messages[useStartPreferences().locale] }
