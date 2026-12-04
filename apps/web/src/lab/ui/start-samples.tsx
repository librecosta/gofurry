import { useState } from 'react'
import { Tabs } from '@base-ui/react/tabs'
import { CalculatorIcon } from '@phosphor-icons/react/dist/ssr/Calculator'
import { QuickAccess } from '../../start/quick-access'
import { QuickAccessProvider, type QuickData } from '../../start/quick-access-data'
import { SearchBox } from '../../start/search-box'
import { RailPanel } from '../../start/side-rails'
import Calculator from '../../start/tools/calculator'
import { WallpaperCard } from '../../start/wallpaper-card'
import { StartCategoryChip } from '../../start/ui/category-chip'
import { StartCheckbox } from '../../start/ui/choice'
import { StartButton, StartTextarea } from '../../start/ui/controls'
import { StartEmptyState, StartNotice, StartProgress, StartSkeleton, StartSpinner } from '../../start/ui/feedback'
import { StartNumberStepper } from '../../start/ui/number-stepper'
import { StartPagination } from '../../start/ui/pagination'
import { StartSlider } from '../../start/ui/range'
import { StartSelect } from '../../start/ui/select'
import { StartTabsList } from '../../start/ui/tabs'
import styles from './start.module.scss'

export function ButtonSample() {
  const [count, setCount] = useState(0)
  return <div className={styles.inline}>
    <StartButton className={styles.action} onClick={() => setCount(count + 1)}>Apply</StartButton>
    <StartButton className={styles.action} disabled>Unavailable</StartButton>
    <output>{count ? 'Applied ' + count : 'Ready'}</output>
  </div>
}

export function FieldsSample() {
  const [unit, setUnit] = useState('km')
  const [count, setCount] = useState<number | null>(2)
  return <div className={styles.fields}>
    <label className={styles.field}>Notes<StartTextarea className={styles.input} rows={2} placeholder="One item per line" /></label>
    <StartSelect label="Distance unit" value={unit} items={[{ value: 'km', label: 'Kilometers' }, { value: 'mi', label: 'Miles' }]} onChange={setUnit} />
    <div className={styles.field}>Quantity
      <StartNumberStepper label="Quantity" decrease="Decrease quantity" increase="Increase quantity"
        min={1} max={5} value={count} onChange={setCount} />
    </div>
  </div>
}

export function TabsSample() {
  const [tab, setTab] = useState('recent')
  return <Tabs.Root value={tab} onValueChange={next => setTab(String(next))} className={styles.tabsDemo}>
    <StartTabsList value={tab} label="Sample views" items={[
      { value: 'recent', label: 'Recent' }, { value: 'saved', label: 'Saved' }, { value: 'shared', label: 'Shared', disabled: true },
    ]} />
    <Tabs.Panel value="recent">Recent items</Tabs.Panel>
    <Tabs.Panel value="saved">Saved items</Tabs.Panel>
  </Tabs.Root>
}

export function RangeSample() {
  const [checked, setChecked] = useState(true)
  const [level, setLevel] = useState(40)
  return <div className={styles.fields}>
    <div className={styles.inline}>
      <label className={styles.inline}><StartCheckbox checked={checked} onCheckedChange={setChecked} /> Enabled</label>
      <label className={styles.inline}><StartCheckbox disabled /> Unavailable</label>
    </div>
    <StartSlider label="Level" min={0} max={100} value={level} onChange={setLevel} disabled={!checked} />
  </div>
}

export function LoadingSample() {
  const [running, setRunning] = useState(true)
  return <div className={styles.fields}>
    <div className={styles.inline}>
      <StartButton className={styles.action} onClick={() => setRunning(value => !value)}>{running ? 'Finish loading' : 'Restart loading'}</StartButton>
      {running && <span className={styles.inline} role="status"><StartSpinner /> Loading</span>}
    </div>
    {running ? <>
      <StartProgress aria-label="Items loaded" max={5} value={2} />
      <StartSkeleton className={styles.loadingBlock} />
    </> : <StartEmptyState>No saved items</StartEmptyState>}
  </div>
}

export function PaginationSample() {
  const [numbered, setNumbered] = useState(2)
  const [compact, setCompact] = useState(2)
  return <div className={styles.paginationSamples}>
    <div><h4>Numbered</h4><StartPagination variant="numbered" label="Numbered pagination" page={numbered} pages={9} onChange={setNumbered} /></div>
    <div><h4>Compact</h4><StartPagination variant="compact" label="Compact pagination" page={compact} pages={4} onChange={setCompact} /></div>
  </div>
}

export function ChipsSample() {
  const [value, setValue] = useState('Web')
  return <div className={styles.inline} role="group" aria-label="Search categories sample">
    {['Web', 'Images', 'Games'].map(label => <StartCategoryChip key={label} selected={value === label} onClick={() => setValue(label)}>{label}</StartCategoryChip>)}
    <StartCategoryChip selected={false} disabled>Unavailable</StartCategoryChip>
  </div>
}

export function NativeSample() {
  return <div className={styles.fields}>
    <div className={styles.inline}>
      <label>Mode <select defaultValue="automatic"><option value="automatic">Automatic</option><option value="manual">Manual</option></select></label>
      <label><input type="checkbox" defaultChecked /> Show hints</label>
    </div>
    <div className={styles.scroller} tabIndex={0} role="region" aria-label="Scrollbar example">
      <p>Scroll to inspect the wallpaper details.</p>
      <dl><dt>Resolution</dt><dd>2560 × 1440</dd><dt>Format</dt><dd>WebP</dd><dt>Collection</dt><dd>Sample scenery</dd></dl>
    </div>
  </div>
}

const quickSample: QuickData = {
  version: 1,
  recent: [],
  pinned: [
    { id: 'archive', name: 'Archive', url: 'https://archive.example/', order: 0 },
    { id: 'atlas', name: 'Atlas', url: 'https://atlas.example/', order: 1 },
  ],
}

export function SearchSample() {
  return <div className={styles.searchScene}><SearchBox /></div>
}

export function QuickAccessSample() {
  return <QuickAccessProvider previewData={quickSample}>
    <div className={styles.quickScene}><QuickAccess /></div>
  </QuickAccessProvider>
}

export function WallpaperSample() {
  const [selected, setSelected] = useState(false)
  const [pinned, setPinned] = useState(false)
  return <div className={styles.wallpaperSample}>
    <WallpaperCard name="After the rain" media={<span className={styles.wallpaperPreview} />}
      selected={selected} pinned={pinned} previewLabel="Preview After the rain"
      pinLabel={pinned ? 'Unpin After the rain' : 'Pin After the rain'}
      onSelect={() => setSelected(true)} onPin={() => setPinned(value => !value)} />
    <StartNotice>{pinned ? 'Pinned for this preview' : selected ? 'Selected for preview' : 'Choose the image to preview it'}</StartNotice>
  </div>
}

export function WidgetSample() {
  const [active, setActive] = useState<string | null>(null)
  return <div className={styles.widgetScene}>
    <RailPanel id="calculator" label="Calculator" icon={<CalculatorIcon size={21} aria-hidden="true" />} side="right"
      active={active} change={(id, open) => setActive(open ? id : null)}>
      <Calculator />
    </RailPanel>
  </div>
}
