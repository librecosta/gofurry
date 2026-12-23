import { useStartPreferences } from './preferences'

const messages = {
  zh: {
    language: '切换为 English', themeLight: '切换为浅色主题', themeDark: '切换为深色主题',
    github: '打开 GoFurry GitHub（新标签页）', brand: 'GoFurry 品牌入口', settings: '设置',
    platforms: '搜索平台', search: '搜索站点或内容…', submit: '搜索（新标签页）',
    showLogo: '显示 GoFurry 标志', toolbar: '操作栏位置', avatarShape: '头像形状', avatarSize: '头像大小',
    square: '圆角方形', circle: '圆形', openHome: '打开 GoFurry',
    showWeather: '显示天气', accountButton: '账户入口', avatar: '头像', settingsIcon: '设置图标', accountMenu: '账户与偏好设置',
    desktop: { label: '桌面菜单', add: '添加网站', wallpaper: '更换壁纸', appearance: '外观设置', clean: '纯净模式', exit: '退出纯净模式' },
    suggestions: '搜索建议',
    weather: {
      title: '天气', loading: '正在获取天气…', details: '天气详情', unavailable: '天气暂不可用', stale: '缓存天气，暂未获取到更新数据。', updated: '更新于',
      selectCity: '选择城市', network: '使用网络位置', locate: '定位当前位置', locating: '正在定位…', locationHint: '需位置权限，仅用于匹配附近城市，不保存精确位置。',
      locationDenied: '未获得位置权限，仍可手动搜索城市。', locationTimeout: '定位超时，请重试或手动搜索城市。', locationFailed: '暂时无法定位，请手动搜索城市。', locationUnsupported: '当前浏览器或连接不支持设备定位，请手动搜索城市。', noNearbyCity: '附近未找到合适城市，请手动搜索。',
      citySearch: '搜索城市（中文 / English）', cityResults: '匹配城市', cityLoading: '正在搜索城市…', cityUnavailable: '城市搜索暂不可用', noCities: '未找到匹配城市', back: '返回天气',
    },
    close: '关闭设置', clear: '清空搜索', navigation: '站内导航', home: '首页', sites: '导航', games: '游戏',
    languageSetting: '语言', appearance: '外观', colorTheme: '配色主题', system: '跟随系统', light: '浅色', dark: '深色',
    colorThemes: {
      original: '原色', amber: '琥珀', glacier: '冰川', dusk: '暮色', rose: '玫瑰', lagoon: '海湾',
      slate: '岩灰', sand: '沙丘', clay: '陶土', indigo: '靛蓝', pine: '松林', cocoa: '可可',
    },
    pagination: { label: '分页', previous: '上一页', next: '下一页',
      jump: (page: number) => `第 ${page} 页`, status: (page: number, pages: number) => `第 ${page} 页，共 ${pages} 页` },
    browser: '跟随浏览器', retry: '重试', basic: '基础', materials: '材质', githubLead: '用心打造，开源于 ', githubStop: '。',
    feedback: { tab: '反馈', qq: 'QQ 交流群', telegram: 'Telegram 频道', email: '官方邮箱', copyGroup: '复制 QQ 交流群群号', copyEmail: '复制邮箱地址' },
    copy: { result: '复制结果', copied: '已复制', failed: '复制失败' },
    material: { label: '视觉材质', transparency: '透明度', blur: '模糊强度', refraction: '折射强度', reset: '恢复默认', frosted: '磨砂玻璃', liquid: '液态玻璃', transparent: '清透玻璃', solid: '纯色卡片' },
    showHomepageEntry: '显示设为主页入口',
    homepagePrompt: {
      entry: '设为主页', title: '使用 GoFurry 浏览器扩展',
      description: '安装适用于 Microsoft Edge 或 Google Chrome 的浏览器扩展，即可将 GoFurry 设为新标签页。',
      unreleased: '扩展暂未发布', download: '前往下载', close: '关闭',
    },
  },
  en: {
    language: 'Switch to 中文', themeLight: 'Switch to light theme', themeDark: 'Switch to dark theme',
    github: 'Open GoFurry GitHub (new tab)', brand: 'GoFurry brand', settings: 'Settings',
    platforms: 'Search platform', search: 'Search sites or content…', submit: 'Search (new tab)',
    showLogo: 'Show GoFurry logo', toolbar: 'Toolbar position', avatarShape: 'Avatar shape', avatarSize: 'Avatar size',
    square: 'Rounded square', circle: 'Circle', openHome: 'Open GoFurry',
    showWeather: 'Show weather', accountButton: 'Account button', avatar: 'Avatar', settingsIcon: 'Settings icon', accountMenu: 'Account and preferences',
    desktop: { label: 'Desktop menu', add: 'Add website', wallpaper: 'Change wallpaper', appearance: 'Appearance', clean: 'Clean view', exit: 'Exit clean view' },
    suggestions: 'Search suggestions',
    weather: {
      title: 'Weather', loading: 'Loading weather…', details: 'Weather details', unavailable: 'Weather unavailable', stale: 'Cached weather; updated data is not available yet.', updated: 'Updated',
      selectCity: 'Choose city', network: 'Use network location', locate: 'Locate current position', locating: 'Locating…', locationHint: 'Location permission matches a nearby city. Precise location is not saved.',
      locationDenied: 'Location permission denied. You can still search for a city.', locationTimeout: 'Location timed out. Retry or search for a city.', locationFailed: 'Location unavailable. Please search for a city.', locationUnsupported: 'Device location is not supported by this browser or connection. Please search for a city.', noNearbyCity: 'No suitable nearby city. Please search manually.',
      citySearch: 'Search cities (中文 / English)', cityResults: 'Matching cities', cityLoading: 'Searching cities…', cityUnavailable: 'City search unavailable', noCities: 'No matching cities', back: 'Back to weather',
    },
    close: 'Close settings', clear: 'Clear search', navigation: 'Site navigation', home: 'Home', sites: 'Sites', games: 'Games',
    languageSetting: 'Language', appearance: 'Appearance', colorTheme: 'Color Theme', system: 'System', light: 'Light', dark: 'Dark',
    colorThemes: {
      original: 'Original', amber: 'Amber', glacier: 'Glacier', dusk: 'Dusk', rose: 'Rose', lagoon: 'Lagoon',
      slate: 'Slate', sand: 'Sand', clay: 'Clay', indigo: 'Indigo', pine: 'Pine', cocoa: 'Cocoa',
    },
    pagination: { label: 'Pagination', previous: 'Previous', next: 'Next',
      jump: (page: number) => `Page ${page}`, status: (page: number, pages: number) => `Page ${page} of ${pages}` },
    browser: 'Browser default', retry: 'Retry', basic: 'General', materials: 'Materials', githubLead: 'Made with care. Open source on ', githubStop: '.',
    feedback: { tab: 'Feedback', qq: 'QQ Group', telegram: 'Telegram Channel', email: 'Email', copyGroup: 'Copy QQ Group number', copyEmail: 'Copy email address' },
    copy: { result: 'Copy result', copied: 'Copied', failed: 'Could not copy' },
    material: { label: 'Visual material', transparency: 'Transparency', blur: 'Blur strength', refraction: 'Refraction strength', reset: 'Reset to defaults', frosted: 'Frosted Glass', liquid: 'Liquid Glass', transparent: 'Transparent Glass', solid: 'Solid' },
    showHomepageEntry: 'Show Set as homepage shortcut',
    homepagePrompt: {
      entry: 'Set as homepage', title: 'Use the GoFurry browser extension',
      description: 'Install the browser extension for Microsoft Edge or Google Chrome to make GoFurry your new tab page.',
      unreleased: 'Extension not yet released', download: 'Download', close: 'Close',
    },
  },
}

export function useStartMessages() { return messages[useStartPreferences().locale] }
