import { useState } from 'react'
import { Dialog } from '@base-ui/react/dialog'
import { RadioGroup } from '@base-ui/react/radio-group'
import { Radio } from '@base-ui/react/radio'
import { CaretRightIcon } from '@phosphor-icons/react/dist/csr/CaretRight'
import { XIcon } from '@phosphor-icons/react/dist/csr/X'
import { AnimatePresence, motion } from 'motion/react'
import { choiceInput } from './choice-input'
import { StartSegmentedControl, StartSwitch } from './ui/choice'
import { useStartMotion } from './ui/motion'
import { cx } from './styles/classes'
import { useWidgetMessages } from './widget-messages'
import { layouts, useWidgets, type WidgetLayout } from './widget-state'
import { WidgetLibrary } from './widget-library'
import controls from './ui/controls.module.scss'
import overlay from './ui/overlays.module.scss'
import settings from './settings.module.scss'
import styles from './widget-manager.module.scss'

export function WidgetManager() {
  const m = useWidgetMessages()
  const { layout, sidebarPosition, floatingPosition, appearance, autoHide, magnification, configure } = useWidgets()
  const [open, setOpen] = useState(false)
  const timing = useStartMotion(0.22)
  const closed = { opacity: 0, y: timing.duration ? 6 : 0 }
  return <div className={styles.manager} data-widget-settings>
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
    {layout !== 'hidden' && <div>
      <h3 className={styles.label}>{m.appearance}</h3>
      <StartSegmentedControl label={m.appearance} value={appearance} wrap onChange={appearance => configure({ appearance })}
        choices={[{ value: 'follow', label: m.follow }, { value: 'light', label: m.light }, { value: 'dark', label: m.dark }]} />
    </div>}
    {(layout === 'dock' || layout === 'sidebar') && <label className={styles.row}>{m.autoHide}
      <StartSwitch checked={autoHide} onCheckedChange={autoHide => configure({ autoHide })} />
    </label>}
    {layout !== 'hidden' && <label className={styles.row}>{m.magnification}
      <StartSwitch checked={magnification} onCheckedChange={magnification => configure({ magnification })} />
    </label>}
    <Dialog.Root open={open} onOpenChange={setOpen}>
      <Dialog.Trigger data-widget-manager-trigger className={settings.wallpaperSetting}>
        <span>{m.manage}</span><span><CaretRightIcon size={14} aria-hidden="true" /></span>
      </Dialog.Trigger>
      <AnimatePresence>{open && <Dialog.Portal keepMounted>
        <Dialog.Backdrop className={overlay.backdrop}
          render={<motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={timing} />} />
        <Dialog.Popup data-widget-manager className={cx(overlay.popup, styles.dialog)}
          render={<motion.div layoutScroll initial={closed} animate={{ opacity: 1, y: 0 }} exit={closed} transition={timing} />}>
          <div className={overlay.heading}>
            <Dialog.Title className={overlay.title}>{m.manage}</Dialog.Title>
            <Dialog.Close className={cx(controls.glass, overlay.close)} aria-label={m.close}><XIcon size={18} aria-hidden="true" /></Dialog.Close>
          </div>
          <WidgetLibrary />
        </Dialog.Popup>
      </Dialog.Portal>}</AnimatePresence>
    </Dialog.Root>
  </div>
}
