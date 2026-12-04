import { useEffect, useState } from 'react'
import { Reorder, useDragControls } from 'motion/react'
import { PushPinIcon } from '@phosphor-icons/react/dist/ssr/PushPin'
import { TrashIcon } from '@phosphor-icons/react/dist/ssr/Trash'
import { StartCombobox } from '../../start/ui/combobox'
import { StartButton } from '../../start/ui/controls'
import { CopyButton } from '../../start/ui/copy-button'
import { KeyboardShortcut } from '../../start/ui/keyboard-shortcut'
import { useStartMotion } from '../../start/ui/motion'
import { StartContextMenu, StartMenuItem, StartMenuSeparator, StartTooltip } from '../../start/ui/overlays'
import { moveSortableItem, type SortDirection } from '../../start/ui/sort-order'
import { SortableHandle, SortableMoves } from '../../start/ui/sortable-list'
import { useStartToast } from '../../start/ui/toast'
import sortable from '../../start/ui/sortable-list.module.scss'
import styles from './start.module.scss'

export function TooltipSample() {
  return <div className={styles.inline}><StartTooltip trigger={<StartButton className={styles.action}>Wallpaper pin</StartButton>}>
    Keep this wallpaper available in the pinned filter.
  </StartTooltip></div>
}

export function ContextMenuSample() {
  const [pinned, setPinned] = useState(false)
  const toast = useStartToast()
  const toggle = () => {
    setPinned(!pinned)
    toast(pinned ? 'Shortcut unpinned' : 'Shortcut pinned', 'success')
  }
  const remove = () => { setPinned(false); toast('Shortcut removed', 'success') }
  return <div className={styles.stack}>
    <div className={styles.inline}>
      <StartContextMenu label="Shortcut actions" trigger={<StartButton className={styles.action} onClick={toggle}>{pinned ? 'Unpin shortcut' : 'Pin shortcut'}</StartButton>}>
        <StartMenuItem onClick={toggle}><PushPinIcon size={15} aria-hidden="true" />{pinned ? 'Unpin shortcut' : 'Pin shortcut'}</StartMenuItem>
        <StartMenuItem disabled>Open in workspace</StartMenuItem>
        <StartMenuSeparator />
        <StartMenuItem tone="danger" disabled={!pinned} onClick={remove}><TrashIcon size={15} aria-hidden="true" />Remove shortcut</StartMenuItem>
      </StartContextMenu>
      <StartButton className={styles.action} disabled={!pinned} onClick={remove}>Remove</StartButton>
    </div>
    <span>Right-click, long-press, or use <KeyboardShortcut keys={['Shift', 'F10']} />.</span>
  </div>
}

const cities = [
  { value: 'chengdu', label: 'Chengdu', description: 'Sichuan · CN' },
  { value: 'copenhagen', label: 'Copenhagen', description: 'Capital Region · DK' },
  { value: 'kyoto', label: 'Kyoto', description: 'Kansai · JP' },
]

export function ComboboxSample() {
  const [query, setQuery] = useState(''), [settled, setSettled] = useState(''), [selected, setSelected] = useState('')
  useEffect(() => {
    const timer = window.setTimeout(() => setSettled(query), 350)
    return () => window.clearTimeout(timer)
  }, [query])
  const loading = Boolean(query.trim()) && query !== settled
  const options = query.trim() && !loading ? cities.filter(city => city.label.toLowerCase().includes(query.trim().toLowerCase())) : []
  return <div className={styles.stack}>
    <StartCombobox label="Find a city" listLabel="Sample cities" query={query} options={options} selected={selected}
      onQueryChange={setQuery} onSelect={city => { setSelected(city.value); setQuery(city.label); setSettled(city.label) }}
      loading={loading} status={loading ? 'Searching cities…' : query.trim() && !options.length ? 'No matching cities' : undefined} />
    {selected && <small>Selected city: {cities.find(city => city.value === selected)?.label}</small>}
  </div>
}

export function ToastSample() {
  const toast = useStartToast()
  return <div className={styles.inline}>
    <StartButton className={styles.action} onClick={() => toast('Wallpaper library updated')}>Information</StartButton>
    <StartButton className={styles.action} onClick={() => toast('Shortcut pinned', 'success')}>Success</StartButton>
    <StartButton className={styles.action} onClick={() => toast('Could not save changes', 'error')}>Error</StartButton>
  </div>
}

export function CopySample() {
  return <div className={styles.inline}>
    <code>https://gofurry.com/start</code>
    <CopyButton value="https://gofurry.com/start" label="Copy sample link" />
    <CopyButton value="" label="Copy unavailable" />
  </div>
}

export function SortableSample() {
  const [items, setItems] = useState(['Calculator', 'Unit Converter', 'Random Tools'])
  return <div className={styles.stack}>
    <span>Drag the handle or use <KeyboardShortcut keys={['↑']} /> and <KeyboardShortcut keys={['↓']} />.</span>
    <Reorder.Group axis="y" values={items} onReorder={setItems} className={sortable.list} aria-label="Sample widget order">
      {items.map((item, index) => <SampleRow key={item} item={item} first={index === 0} last={index === items.length - 1}
        move={direction => setItems(current => moveSortableItem(current, item, direction))} />)}
    </Reorder.Group>
  </div>
}

function SampleRow({ item, first, last, move }: { item: string; first: boolean; last: boolean; move: (direction: SortDirection) => void }) {
  const drag = useDragControls()
  const transition = useStartMotion(0.36)
  return <Reorder.Item value={item} dragListener={false} dragControls={drag} dragElastic={0} dragMomentum={false}
    layout="position" transition={transition} className={sortable.row}>
    <SortableHandle label={`Reorder ${item}`} drag={drag} move={move} />
    <span className={sortable.name}>{item}</span>
    <SortableMoves first={first} last={last} up={`Move up ${item}`} down={`Move down ${item}`} move={move} />
  </Reorder.Item>
}
