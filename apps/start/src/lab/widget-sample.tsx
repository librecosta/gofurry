import { useState } from 'react'
import { SlidersIcon } from '@phosphor-icons/react/dist/csr/Sliders'
import { RowsIcon } from '@phosphor-icons/react/dist/csr/Rows'
import { CardsIcon } from '@phosphor-icons/react/dist/csr/Cards'
import { SpinnerIcon } from '@phosphor-icons/react/dist/csr/Spinner'
import { CursorClickIcon } from '@phosphor-icons/react/dist/csr/CursorClick'
import { ImageIcon } from '@phosphor-icons/react/dist/csr/Image'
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
  ] as const).map(([id, Icon, Panel]) => ({ id, Icon, Panel, name: { en: id, zh: id } })),
]

export function WidgetSample() {
  return <WidgetProvider preview><Preview /></WidgetProvider>
}

function Preview() {
  const { widgets } = useWidgets()
  const [preset, setPreset] = useState({ count: '6', widgets })
  const value = widgets === preset.widgets ? preset.count : 'added'
  return <div className={styles.widgetDemo}>
    <StartSegmentedControl label="Widget count" value={value} onChange={count => setPreset({ count, widgets })}
      choices={['1', '3', '6', '10', 'added'].map(key => ({ value: key, label: key === 'added' ? 'Added' : key }))} />
    <div className={styles.widgetScene}>
      <WidgetBar items={value === 'added' ? undefined : samples.slice(0, Number(value))} />
    </div>
    <WidgetManager />
  </div>
}
