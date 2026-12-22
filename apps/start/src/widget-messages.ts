import { useStartPreferences } from './preferences'

const messages = {
  zh: {
    widgets: '组件', layout: '布局', dock: 'Dock', floating: '悬浮球', sidebar: '侧边栏', hidden: '隐藏',
    position: '位置', left: '左侧', right: '右侧', 'bottom-left': '左下角', 'bottom-right': '右下角',
    autoHide: '自动隐藏', magnification: '悬停放大', expand: '展开组件', collapse: '收起组件',
    calculator: '计算器', random: '随机工具', units: '单位换算', back: '返回工具列表',
    close: '关闭', loading: '正在加载…', loadError: '未能加载，请刷新后重试。', reload: '刷新页面',
    added: '已添加', available: '可添加', add: '添加', remove: '移除', empty: '还没有添加组件。',
    reorder: '移动顺序', up: '上移', down: '下移', reorderHelp: '拖动手柄，或使用上下方向键调整顺序。',
  },
  en: {
    widgets: 'Widgets', layout: 'Layout', dock: 'Dock', floating: 'Floating button', sidebar: 'Sidebar', hidden: 'Hidden',
    position: 'Position', left: 'Left', right: 'Right', 'bottom-left': 'Bottom left', 'bottom-right': 'Bottom right',
    autoHide: 'Auto-hide', magnification: 'Magnify on hover', expand: 'Show widgets', collapse: 'Collapse widgets',
    calculator: 'Calculator', random: 'Random tools', units: 'Unit converter', back: 'Back to tools',
    close: 'Close', loading: 'Loading…', loadError: 'Could not load. Refresh the page to try again.', reload: 'Refresh page',
    added: 'Added', available: 'Available', add: 'Add', remove: 'Remove', empty: 'No widgets added yet.',
    reorder: 'Reorder', up: 'Move up', down: 'Move down', reorderHelp: 'Drag the handle or use the Up and Down arrow keys.',
  },
}

export function useWidgetMessages() { return messages[useStartPreferences().locale] }
