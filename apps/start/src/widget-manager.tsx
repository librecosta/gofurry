import { useId, useRef, useState, type RefObject } from 'react'
import { RadioGroup } from '@base-ui/react/radio-group'
import { Radio } from '@base-ui/react/radio'
import { TrashIcon } from '@phosphor-icons/react/dist/csr/Trash'
import { PlusIcon } from '@phosphor-icons/react/dist/csr/Plus'
import { Reorder, useDragControls } from 'motion/react'
import { choiceInput } from './choice-input'
import { StartSegmentedControl, StartSwitch } from './ui/choice'
import { useStartMotion } from './ui/motion'
import { useStartPreferences } from './preferences'
import { cx } from './styles/classes'
import { useWidgetMessages } from './widget-messages'
import { getWidget, widgetCatalog, type WidgetId } from './widget-catalog'
import { layouts, useWidgets, type WidgetLayout } from './widget-state'
import { moveSortableItem, type SortDirection } from './ui/sort-order'
import { SortableAction, SortableHandle, SortableMoves } from './ui/sortable-list'
import sortableStyles from './ui/sortable-list.module.scss'
import styles from './widget-manager.module.scss'

export function WidgetManager() {
  const { locale } = useStartPreferences()
  const m = useWidgetMessages()
  const { widgets, toggleWidget, layout, sidebarPosition, floatingPosition, autoHide, magnification, configure } = useWidgets()
  const available = widgetCatalog.filter(item => !widgets.includes(item.id))
  return <div className={styles.manager} data-widget-manager>
    <RadioGroup aria-label={m.layout} value={layout} onValueChange={(layout: WidgetLayout) => configure({ layout })} className={styles.layouts}>
      {layouts.map(value => <Radio.Root inputRef={choiceInput} key={value} value={value} className={styles.choice}>
        <span aria-hidden="true" className={styles.frame} data-layout={value}
          data-position={value === 'sidebar' ? sidebarPosition : value === 'floating' ? floatingPosition : undefined} />
        {m[value]}
      </Radio.Root>)}
    </RadioGroup>
    {layout === 'sidebar' && <div className={styles.row}>{m.position}
      <StartSegmentedControl label={m.position} value={sidebarPosition} onChange={sidebarPosition => configure({ sidebarPosition })}
        choices={[{ value: 'left', label: m.left }, { value: 'right', label: m.right }]} />
    </div>}
    {layout === 'floating' && <div className={styles.row}>{m.position}
      <StartSegmentedControl label={m.position} value={floatingPosition} onChange={floatingPosition => configure({ floatingPosition })}
        choices={[{ value: 'bottom-left', label: m['bottom-left'] }, { value: 'bottom-right', label: m['bottom-right'] }]} />
    </div>}
    {(layout === 'dock' || layout === 'sidebar') && <label className={styles.row}>{m.autoHide}
      <StartSwitch checked={autoHide} onCheckedChange={autoHide => configure({ autoHide })} />
    </label>}
    {layout === 'dock' && <label className={styles.row}>{m.magnification}
      <StartSwitch checked={magnification} onCheckedChange={magnification => configure({ magnification })} />
    </label>}
    <section className={styles.group}>
      <h3 className={styles.label}>{m.added}</h3>
      <AddedWidgets />
    </section>
    {available.length > 0 && <section className={styles.group}>
      <h3 className={styles.label}>{m.available}</h3>
      {available.map(({ id, name, Icon }) => <div key={id} className={cx(sortableStyles.row, styles.available)}>
        <Icon size={19} aria-hidden="true" />
        <span className={sortableStyles.name}>{name[locale]}</span>
        <SortableAction aria-label={m.add + ' ' + name[locale]} onClick={() => toggleWidget(id)}>
          <PlusIcon size={16} aria-hidden="true" />
        </SortableAction>
      </div>)}
    </section>}
  </div>
}

function AddedWidgets() {
  const m = useWidgetMessages()
  const { widgets, reorder } = useWidgets()
  const [draft, setDraft] = useState<WidgetId[] | null>(null)
  const draggingOrder = useRef<WidgetId[] | null>(null)
  const list = useRef<HTMLUListElement>(null)
  const reorderHelp = useId()
  if (!widgets.length) return <p className={styles.empty}>{m.empty}</p>

  const order = draft?.length === widgets.length && draft.every(id => widgets.includes(id)) ? draft : widgets
  return <>
    {widgets.length > 1 && <p className={styles.help} id={reorderHelp}>{m.reorderHelp}</p>}
    <Reorder.Group ref={list} axis="y" values={order} onReorder={next => { draggingOrder.current = next; setDraft(next) }} className={sortableStyles.list}>
      {order.map((id, index) => <AddedWidget key={id} id={id} sortable={widgets.length > 1} help={reorderHelp} list={list}
        first={index === 0} last={index === order.length - 1}
        move={offset => reorder(moveSortableItem(widgets, id, offset))}
        commit={() => {
          if (draggingOrder.current) reorder(draggingOrder.current)
          draggingOrder.current = null
          setDraft(null)
        }} />)}
    </Reorder.Group>
  </>
}

function AddedWidget({ id, sortable, first, last, list, help, move, commit }: {
  id: WidgetId; sortable: boolean; first: boolean; last: boolean; list: RefObject<HTMLUListElement | null>
  help: string; move: (offset: SortDirection) => void; commit: () => void
}) {
  const { locale } = useStartPreferences()
  const m = useWidgetMessages()
  const { toggleWidget } = useWidgets()
  const { Icon, name } = getWidget(id)
  const drag = useDragControls()
  const timing = useStartMotion(0.36)
  return <Reorder.Item value={id} dragListener={false} dragControls={drag} dragConstraints={list} dragElastic={0} dragMomentum={false}
    layout="position" transition={timing} whileDrag={{ opacity: 0.8 }} onDragEnd={commit} className={sortableStyles.row}>
    {sortable && <SortableHandle label={`${m.reorder} ${name[locale]}`} description={help} drag={drag} move={move} />}
    <Icon size={19} aria-hidden="true" />
    <span className={sortableStyles.name}>{name[locale]}</span>
    {sortable && <SortableMoves first={first} last={last} up={`${m.up} ${name[locale]}`} down={`${m.down} ${name[locale]}`} move={move} />}
    <SortableAction aria-label={`${m.remove} ${name[locale]}`} onClick={() => toggleWidget(id)}>
      <TrashIcon size={16} aria-hidden="true" />
    </SortableAction>
  </Reorder.Item>
}
