import { SettingsPanel } from './settings'
import { Dialog } from '@base-ui/react/dialog'
import { GearSixIcon } from '@phosphor-icons/react/dist/csr/GearSix'
import { useEffect, useImperativeHandle, useRef, useState, type RefObject } from 'react'
import { useQuickAccess } from './quick-access-data'
import { useStartMessages } from './messages'
import { DeferredPanel } from './ui/deferred-panel'
import { cx } from './styles/classes'
import controls from './ui/controls.module.scss'
import styles from './chrome.module.scss'

const loadLibrary = () => import('./wallpaper-library')

export function StartSettings({ open, setOpen, anchor }: {
  open: boolean; setOpen: (open: boolean) => void; anchor?: RefObject<HTMLButtonElement | null>
}) {
  const { settings } = useQuickAccess()
  const m = useStartMessages()
  const gear = useRef<HTMLButtonElement>(null)
  const trigger = anchor ?? gear
  const [tab, setTab] = useState('basic')
  const [library, setLibrary] = useState(false)
  useEffect(() => {
    // Only warm the UI. DeferredPanel owns explicit retry on entry.
    if (open) void loadLibrary().catch(() => {})
  }, [open])
  useImperativeHandle(settings, () => (target = 'quick') => {
    if (target === 'wallpaper') { setOpen(false); setLibrary(true); return }
    setTab(target)
    setOpen(true)
  })
  return <>
    <Dialog.Root open={open} onOpenChange={value => { if (value) setTab('basic'); setOpen(value) }}>
      {!anchor && <Dialog.Trigger ref={gear} aria-label={m.settings} data-start-settings
        className={cx(controls.header, styles.action)}><GearSixIcon size={21} aria-hidden="true" /></Dialog.Trigger>}
      <SettingsPanel open={open} close={() => setOpen(false)} trigger={trigger}
          tab={tab} setTab={setTab} resetTab={!!anchor} showLibrary={() => setLibrary(true)} />
    </Dialog.Root>
    <DeferredPanel open={library} load={loadLibrary} close={() => setLibrary(false)}>
      {({ WallpaperLibrary }) => <WallpaperLibrary open={library} close={() => setLibrary(false)} finalFocus={trigger} />}
    </DeferredPanel>
  </>
}
