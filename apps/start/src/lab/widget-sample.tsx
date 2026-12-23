import { QuickAccessProvider } from '../quick-access-data'
import { useState } from 'react'
import { SlidersIcon } from '@phosphor-icons/react/dist/csr/Sliders'
import { RowsIcon } from '@phosphor-icons/react/dist/csr/Rows'
import { CardsIcon } from '@phosphor-icons/react/dist/csr/Cards'
import { SpinnerIcon } from '@phosphor-icons/react/dist/csr/Spinner'
import { CursorClickIcon } from '@phosphor-icons/react/dist/csr/CursorClick'
import { ImageIcon } from '@phosphor-icons/react/dist/csr/Image'
import { HouseIcon } from '@phosphor-icons/react/dist/csr/House'
import { useStartPreferences } from '../preferences'
import { WidgetBar } from '../widget-bar'
import { WidgetManager } from '../widget-manager'
import { WidgetProvider, useWidgets } from '../widget-state'
import { widgetCatalog, type Widget } from '../widget-catalog'
import { StartSegmentedControl } from '../ui/choice'
import { ButtonSample, LoadingSample, PaginationSample, RangeSample, TabsSample, WallpaperSample } from './start-samples'
import styles from './start.module.scss'

const samples: Widget[] = [
  ...widgetCatalog,
  ...([
    ['Sliders', SlidersIcon, RangeSample], ['Tabs', RowsIcon, TabsSample], ['Wallpaper', ImageIcon, WallpaperSample],
    ['Pagination', CardsIcon, PaginationSample], ['Buttons', CursorClickIcon, ButtonSample], ['Loading', SpinnerIcon, LoadingSample],
  ] as const).map(([id, Icon, Panel]) => ({ id, Icon, load: async () => ({ default: Panel }), name: { en: id, zh: id } })),
]

const reference: Widget[] = [
  { id: 'home', Icon: HouseIcon, name: { en: 'Home', zh: '首页' }, load: async () => ({ default: ButtonSample }) },
  ...samples.slice(0, 6),
]

export function WidgetSample() {
  return <WidgetProvider preview><QuickAccessProvider previewData={[]}><Preview /></QuickAccessProvider></WidgetProvider>
}

function Preview() {
  const { widgets, configure } = useWidgets()
  const { theme, startMaterial, colorTheme, setTheme, setStartMaterial, setColorTheme } = useStartPreferences()
  const [preset, setPreset] = useState({ count: '6', widgets })
  const value = widgets === preset.widgets ? preset.count : 'added'
  const items = value === 'added' ? undefined : value === '7' ? reference : samples.slice(0, Number(value))
  return <div className={styles.widgetDemo}>
    <StartSegmentedControl label="Widget count" value={value} wrap onChange={count => {
      setPreset({ count, widgets })
      if (count === '7') {
        configure({ layout: 'dock', appearance: 'follow', magnification: true, autoHide: false })
        setTheme('dark')
        setStartMaterial('solid')
        setColorTheme('original')
      }
    }}
      choices={['1', '3', '6', '7', '10', 'added'].map(key => ({ value: key, label: key === 'added' ? 'Added' : key }))} />
    <div className={styles.widgetScene} data-reference={value === '7' && theme === 'dark' && startMaterial === 'solid' && colorTheme === 'original' || undefined}>
      <WidgetBar items={items} />
    </div>
    <WidgetManager />
  </div>
}
