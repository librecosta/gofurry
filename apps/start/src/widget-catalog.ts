import { lazy, type ComponentType } from 'react'
import { ChartBarIcon } from '@phosphor-icons/react/dist/csr/ChartBar'
import { ImagesSquareIcon } from '@phosphor-icons/react/dist/csr/ImagesSquare'
import { SparkleIcon } from '@phosphor-icons/react/dist/csr/Sparkle'
import { ToolboxIcon } from '@phosphor-icons/react/dist/csr/Toolbox'
import { CalculatorIcon } from '@phosphor-icons/react/dist/csr/Calculator'
import { DiceFiveIcon } from '@phosphor-icons/react/dist/csr/DiceFive'
import { RulerIcon } from '@phosphor-icons/react/dist/csr/Ruler'
import type { Locale } from './i18n'

export const tools = [
  { id: 'calculator', Icon: CalculatorIcon, Panel: lazy(() => import('./tools/calculator')) },
  { id: 'random', Icon: DiceFiveIcon, Panel: lazy(() => import('./tools/random')) },
  { id: 'units', Icon: RulerIcon, Panel: lazy(() => import('./tools/units')) },
] as const

export type Widget = {
  id: string
  name: Record<Locale, string>
  Icon: typeof ToolboxIcon
} & ({ Panel: ComponentType; tools?: never } | { tools: typeof tools; Panel?: never })

export const widgetCatalog = [{
  id: 'tools',
  name: { zh: '工具', en: 'Tools' },
  Icon: ToolboxIcon,
  tools,
}, {
  id: 'ai-hub',
  name: { zh: 'AI Hub', en: 'AI Hub' },
  Icon: SparkleIcon,
  Panel: lazy(() => import('./tools/ai-hub')),
}, {
  id: 'asset-hub',
  name: { zh: 'Asset Hub', en: 'Asset Hub' },
  Icon: ImagesSquareIcon,
  Panel: lazy(() => import('./tools/asset-hub')),
}, {
  id: 'game-data-hub',
  name: { zh: 'Game Data Hub', en: 'Game Data Hub' },
  Icon: ChartBarIcon,
  Panel: lazy(() => import('./tools/game-data-hub')),
}] as const satisfies readonly Widget[]

export type WidgetId = typeof widgetCatalog[number]['id']
export const registeredWidgets = widgetCatalog.map(widget => widget.id)
export function getWidget(id: WidgetId) {
  return widgetCatalog.find(widget => widget.id === id)!
}
