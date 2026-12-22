import { Radio } from '@base-ui/react/radio'
import { RadioGroup } from '@base-ui/react/radio-group'
import { CaretRightIcon } from '@phosphor-icons/react/dist/csr/CaretRight'
import { choiceInput } from './choice-input'
import { useStartMessages } from './messages'
import { corners, positions, useStartPreferences } from './preferences'
import { useQuickAccess } from './quick-access-data'
import { useQuickMessages } from './quick-access-messages'
import { StartRadio, StartSegmentedControl, StartSwitch } from './ui/choice'
import styles from './settings.module.scss'

function Options<T extends number | string>({ label, value, values, names, change }: {
  label: string; value: T; values: readonly T[]; names: string[]; change: (value: T) => void
}) {
  return <div className={styles.field}>
    <div className={styles.label}>{label}</div>
    <StartSegmentedControl wrap label={label} value={String(value)}
      choices={values.map((item, i) => ({ value: String(item), label: names[i] }))}
      onChange={next => change(values.find(item => String(item) === next)!)} />
  </div>
}

export function ToolbarPlacement() {
  const { toolbarPosition, setLayout } = useStartPreferences()
  const { toolbar } = useStartMessages()
  const { locations } = useQuickMessages()
  return <RadioGroup aria-label={toolbar} value={toolbarPosition} className={styles.placement}
    onValueChange={value => setLayout({ toolbarPosition: value })}>
    <div className={styles.label}>{toolbar}</div>
    <div className={styles.corners}>
      {corners.map((corner, i) => <Radio.Root key={corner} inputRef={choiceInput} value={corner}
        className={styles.point} aria-label={locations[[0, 2, 6, 8][i]]} />)}
    </div>
  </RadioGroup>
}

export function SearchSettings() {
  const m = useQuickMessages()
  const { searchMode, searchLayout, clockFormat, searchPosition, searchShape, searchWidth, searchHeight, engineDisplay, suggestions, setLayout } = useStartPreferences()
  return <>
    <Options label={m.mode} value={searchMode} values={['visible', 'typing', 'hidden'] as const}
      names={[m.visible, m.typing, m.hidden]} change={searchMode => setLayout({ searchMode })} />
    {searchMode !== 'hidden' && <>
      <Options label={m.searchLayout} value={searchLayout} values={['search', 'search-clock'] as const}
        names={[m.searchOnly, m.withClock]} change={searchLayout => setLayout({ searchLayout })} />
      {searchLayout === 'search-clock' && <Options label={m.timeFormat} value={clockFormat} values={['24h', '12h'] as const}
        names={[m.hour24, m.hour12]} change={clockFormat => setLayout({ clockFormat })} />}
      <Options label={m.position} value={searchPosition} values={['upper', 'center', 'bottom'] as const}
        names={[m.upper, m.center, m.bottom]} change={searchPosition => setLayout({ searchPosition })} />
      <Options label={m.width} value={searchWidth} values={[360, 500, 600, 720] as const}
        names={['S', m.standard, 'L', 'XL']} change={searchWidth => setLayout({ searchWidth })} />
      <Options label={m.height} value={searchHeight} values={[48, 56, 64] as const}
        names={[m.standard, 'L', 'XL']} change={searchHeight => setLayout({ searchHeight })} />
      <Options label={m.shape} value={searchShape} values={['rounded', 'pill'] as const}
        names={[m.rounded, m.pill]} change={searchShape => setLayout({ searchShape })} />
      <Options label={m.engines} value={engineDisplay} values={['auto', 'list', 'dropdown'] as const}
        names={[m.auto, searchPosition === 'bottom' ? m.above : m.list, m.dropdown]} change={engineDisplay => setLayout({ engineDisplay })} />
      <label className={styles.quickSetting}>{m.suggestions}<StartSwitch checked={suggestions} onCheckedChange={suggestions => setLayout({ suggestions })} /></label>
    </>}
  </>
}

export function QuickSettings({ manage }: { manage?: () => void }) {
  const m = useQuickMessages()
  const { quickAccess, setQuickAccess, quickPosition, quickLines, quickSize, showNames, showAdd, setLayout } = useStartPreferences()
  const { openLauncher } = useQuickAccess()
  return <>
    <label className={styles.quickSetting}>{m.toggle}<StartSwitch checked={quickAccess} onCheckedChange={setQuickAccess} /></label>
    {quickAccess && <>
      <RadioGroup aria-label={m.placement} value={quickPosition} className={styles.placement}
        onValueChange={value => {
          const position = positions.find(key => key === value)
          if (position) setLayout({ quickPosition: position })
        }}>
        <div><div className={styles.label}>{m.placement}</div>
          <StartRadio value="follow" checked={quickPosition === 'follow'}>{m.follow}</StartRadio>
        </div>
        <div className={styles.matrix}>
          {positions.slice(1).map((value, i) => <Radio.Root inputRef={choiceInput} key={value} value={value}
            aria-label={m.locations[i]} className={styles.point} />)}
        </div>
      </RadioGroup>
      <Options label={quickPosition.startsWith('middle') ? m.columns : m.rows} value={quickLines}
        values={[1, 2, 3] as const} names={['1', '2', '3']} change={quickLines => setLayout({ quickLines })} />
      <Options label={m.size} value={quickSize} values={[36, 44, 56] as const}
        names={[m.small, m.standard, m.large]} change={quickSize => setLayout({ quickSize })} />
      <label className={styles.quickSetting}>{m.names}<StartSwitch checked={showNames} onCheckedChange={showNames => setLayout({ showNames })} /></label>
      <label className={styles.quickSetting}>{m.showAdd}<StartSwitch checked={showAdd} onCheckedChange={showAdd => setLayout({ showAdd })} /></label>
    </>}
    <button type="button" className={styles.wallpaperSetting} aria-haspopup="dialog" onClick={event => manage ? manage() : openLauncher({ source: 'settings', editing: true, trigger: event.currentTarget })}>
      {m.title}<CaretRightIcon size={16} aria-hidden="true" />
    </button>
  </>
}
