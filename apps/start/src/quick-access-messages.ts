import { useStartPreferences } from './preferences'

const messages = {
  zh: {
    search: '搜索', mode: '显示方式', visible: '始终显示', typing: '输入唤醒', hidden: '隐藏',
    position: '搜索框位置', upper: '靠上', center: '居中', width: '搜索框宽度', height: '搜索框高度',
    engines: '搜索引擎', auto: '自动', list: '下方列表', dropdown: '框内下拉', suggestions: '显示搜索建议',
    quick: '快捷访问', toggle: '显示快捷访问', title: '管理快捷访问', close: '关闭快捷访问管理',
    placement: '快捷访问位置', follow: '跟随搜索框',
    locations: ['左上', '顶部居中', '右上', '左侧居中', '正中央', '右侧居中', '左下', '底部居中', '右下'],
    rows: '行数', columns: '列数', size: '图标大小', small: '小', standard: '标准', large: '大',
    names: '显示网站名称', showAdd: '显示添加按钮', page: '快捷访问第 {n} 页',
    add: '添加网站', edit: '编辑', name: '名称', url: '网址', save: '保存', cancel: '取消编辑', empty: '尚未添加网站',
    unavailable: '当前浏览器无法安全添加快捷方式。',
    invalid: '请输入名称和有效的 HTTP/HTTPS 网址，网址不能包含账号密码或与其他站点重复。',
    remove: '删除', removed: '已移除站点', up: '上移', down: '下移', drag: '拖动排序',
  },
  en: {
    search: 'Search', mode: 'Display', visible: 'Always visible', typing: 'Show on typing', hidden: 'Hidden',
    position: 'Search position', upper: 'Upper', center: 'Center', width: 'Search width', height: 'Search height',
    engines: 'Search engines', auto: 'Auto', list: 'List below', dropdown: 'Dropdown', suggestions: 'Show search suggestions',
    quick: 'Quick access', toggle: 'Show quick access', title: 'Manage quick access', close: 'Close quick access manager',
    placement: 'Quick access position', follow: 'Follow search box',
    locations: ['Top left', 'Top center', 'Top right', 'Middle left', 'Center', 'Middle right', 'Bottom left', 'Bottom center', 'Bottom right'],
    rows: 'Rows', columns: 'Columns', size: 'Icon size', small: 'Small', standard: 'Standard', large: 'Large',
    names: 'Show site names', showAdd: 'Show add button', page: 'Quick access page {n}',
    add: 'Add site', edit: 'Edit', name: 'Name', url: 'URL', save: 'Save', cancel: 'Cancel edit', empty: 'No sites yet',
    unavailable: 'This browser cannot add shortcuts securely.',
    invalid: 'Enter a name and a valid HTTP/HTTPS URL without credentials or duplicate sites.',
    remove: 'Delete', removed: 'Site removed', up: 'Move up', down: 'Move down', drag: 'Drag to reorder',
  },
}
export function useQuickMessages() { return messages[useStartPreferences().locale] }
