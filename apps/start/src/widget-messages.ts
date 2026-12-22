import { useStartPreferences } from './preferences'

const messages = {
  zh: {
    widgets: '组件', layout: '布局', dock: 'Dock', floating: '悬浮球', sidebar: '侧边栏', hidden: '隐藏',
    position: '位置', left: '左侧', right: '右侧', 'bottom-left': '左下角', 'bottom-right': '右下角',
    appearance: '组件栏外观', follow: '跟随 Start', light: '浅色', dark: '深色',
    autoHide: '智能收起', magnification: '悬停放大', expand: '展开组件', collapse: '收起组件',
    calculator: '计算器', random: '随机工具', units: '单位换算', back: '返回小工具列表',
    close: '关闭', loading: '正在加载…', loadError: '未能加载，请刷新后重试。', reload: '刷新页面',
    manage: '管理组件', noMatches: '未找到匹配的组件。',
    search: '搜索组件', categories: '组件分类', all: '全部组件', tabs: '组件管理',
    added: '已添加', library: '组件库', add: '添加', remove: '移除', empty: '还没有添加组件。',
    reorder: '移动顺序', up: '上移', down: '下移', reorderHelp: '拖动手柄，或使用上下方向键调整顺序。',
  },
  en: {
    widgets: 'Widgets', layout: 'Layout', dock: 'Dock', floating: 'Floating button', sidebar: 'Sidebar', hidden: 'Hidden',
    position: 'Position', left: 'Left', right: 'Right', 'bottom-left': 'Bottom left', 'bottom-right': 'Bottom right',
    appearance: 'Widget bar appearance', follow: 'Follow Start', light: 'Light', dark: 'Dark',
    autoHide: 'Smart collapse', magnification: 'Magnify on hover', expand: 'Show widgets', collapse: 'Collapse widgets',
    calculator: 'Calculator', random: 'Random tools', units: 'Unit converter', back: 'Back to tools',
    close: 'Close', loading: 'Loading…', loadError: 'Could not load. Refresh the page to try again.', reload: 'Refresh page',
    manage: 'Manage widgets', noMatches: 'No matching widgets.',
    search: 'Search widgets', categories: 'Widget categories', all: 'All widgets', tabs: 'Widget management',
    added: 'Added', library: 'Library', add: 'Add', remove: 'Remove', empty: 'No widgets added yet.',
    reorder: 'Reorder', up: 'Move up', down: 'Move down', reorderHelp: 'Drag the handle or use the Up and Down arrow keys.',
  },
}

export function useWidgetMessages() { return messages[useStartPreferences().locale] }
