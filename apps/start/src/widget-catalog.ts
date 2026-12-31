import GameDataHub from './tools/game-data-hub'
import AssetHub from './tools/asset-hub'
import AiHub from './tools/ai-hub'
import Units from './tools/units'
import Random from './tools/random'
import Calculator from './tools/calculator'
import { SquaresFourIcon } from '@phosphor-icons/react/dist/csr/SquaresFour'
import type { ComponentType } from 'react'
import { ChartBarIcon } from '@phosphor-icons/react/dist/csr/ChartBar'
import { ImagesSquareIcon } from '@phosphor-icons/react/dist/csr/ImagesSquare'
import { SparkleIcon } from '@phosphor-icons/react/dist/csr/Sparkle'
import { ToolboxIcon } from '@phosphor-icons/react/dist/csr/Toolbox'
import { CalculatorIcon } from '@phosphor-icons/react/dist/csr/Calculator'
import { DiceFiveIcon } from '@phosphor-icons/react/dist/csr/DiceFive'
import { RulerIcon } from '@phosphor-icons/react/dist/csr/Ruler'
import type { Locale } from './i18n'

export const tools = [
  { id: 'calculator', Icon: CalculatorIcon, Panel: Calculator },
  { id: 'random', Icon: DiceFiveIcon, Panel: Random },
  { id: 'units', Icon: RulerIcon, Panel: Units },
] as const

export type Widget = {
  id: string
  name: Record<Locale, string>
  Icon: typeof ToolboxIcon
} & ({ launcher: true; Panel?: never; tools?: never } | { Panel: ComponentType; tools?: never } | { tools: typeof tools; Panel?: never })

export const widgetCategories = {
  utilities: { zh: '实用', en: 'Utilities' },
  navigation: { zh: '导航', en: 'Navigation' },
} as const

type CatalogEntry = Widget & {
  category: keyof typeof widgetCategories
  description: Record<Locale, string>
}

export const widgetCatalog = [{
  id: 'tools',
  name: { zh: '小工具', en: 'Tools' },
  description: { zh: '计算器、随机工具和单位换算。', en: 'Calculator, random tools and unit converter.' },
  category: 'utilities',
  Icon: ToolboxIcon,
  tools,
}, {
  id: 'quick-access',
  name: { zh: '快捷访问', en: 'Quick Access' },
  description: { zh: '打开常用网站，整理文件夹和桌面入口。', en: 'Launch sites and organize folders and desktop shortcuts.' },
  category: 'utilities',
  Icon: SquaresFourIcon,
  launcher: true,
}, {
  id: 'ai-hub',
  name: { zh: 'AI Hub', en: 'AI Hub' },
  description: { zh: '打开常用 AI 平台的官方网页。', en: 'Open the official sites of popular AI platforms.' },
  category: 'navigation',
  Icon: SparkleIcon,
  Panel: AiHub,
}, {
  id: 'asset-hub',
  name: { zh: 'Asset Hub', en: 'Asset Hub' },
  description: { zh: '常用创作素材与资源网站。', en: 'Creative assets and resource sites.' },
  category: 'navigation',
  Icon: ImagesSquareIcon,
  Panel: AssetHub,
}, {
  id: 'game-data-hub',
  name: { zh: 'Game Data Hub', en: 'Game Data Hub' },
  description: { zh: '游戏销量、玩家数据与技术资料。', en: 'Game sales, player analytics and technical references.' },
  category: 'navigation',
  Icon: ChartBarIcon,
  Panel: GameDataHub,
}] as const satisfies readonly CatalogEntry[]

export type WidgetId = typeof widgetCatalog[number]['id']
export const registeredWidgets = widgetCatalog.map(widget => widget.id)
export function getWidget(id: WidgetId) {
  return widgetCatalog.find(widget => widget.id === id)!
}
