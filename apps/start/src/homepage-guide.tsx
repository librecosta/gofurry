import { useCopy } from './use-copy'
import { useEffect, useRef } from 'react'
import { Popover } from '@base-ui/react/popover'
import { AnimatePresence, motion } from 'motion/react'
import { useStartMotion } from './ui/motion'
import { cx } from './styles/classes'
import overlays from './ui/overlays.module.scss'
import controls from './ui/controls.module.scss'
import styles from './homepage-guide.module.scss'
import { useStartMessages } from './messages'

const mobileQuery = '(max-width: 767px), (hover: none) and (pointer: coarse)'

export function HomepageGuide({ open, blocked, setOpen }: {
  open: boolean; blocked: boolean; setOpen: (open: boolean) => void
}) {
  const { homepagePrompt: m, copy } = useStartMessages()
  const address = new URL(import.meta.env.BASE_URL, location.origin).href
  const clipboard = useCopy(address)
  const popup = useRef<HTMLDivElement>(null)
  const transition = useStartMotion(0.18)

  useEffect(() => {
    if (!open) return
    const mobile = matchMedia(mobileQuery)
    const closeOnMobile = () => { if (mobile.matches) setOpen(false) }
    closeOnMobile()
    mobile.addEventListener('change', closeOnMobile)
    return () => mobile.removeEventListener('change', closeOnMobile)
  }, [open, setOpen])

  return <Popover.Root open={open} onOpenChange={setOpen}>
    <Popover.Trigger data-start-homepage className={cx(controls.header, styles.trigger)}>{m.entry}</Popover.Trigger>
    {!blocked && <AnimatePresence>{open && <Popover.Portal keepMounted>
      <Popover.Positioner positionMethod="fixed" side="bottom" align="center"
        sideOffset={6} collisionPadding={16} collisionAvoidance={{ side: 'none', align: 'shift', fallbackAxisSide: 'none' }} className={styles.positioner}>
        <Popover.Popup ref={popup} data-start-homepage-guide className={cx(overlays.menu, styles.popup)}
          initialFocus={type => type === 'keyboard' ? true : popup.current}
          render={<motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={transition} />}>
          <Popover.Title className={styles.title}>{m.title}</Popover.Title>
          <Popover.Description className={styles.description}>{m.description}</Popover.Description>
          <input className={styles.address} aria-label={m.copy} readOnly value={address} onFocus={e => e.target.select()} />
          <span className={styles.notice} role="status">{clipboard.status === 'failed' ? m.manual : clipboard.status && copy.copied}</span>
          <div className={styles.actions}>
            <button type="button" disabled={clipboard.busy} onClick={clipboard.copy} className={cx(controls.glass, styles.button)}>{m.copy}</button>
            <Popover.Close className={cx(controls.glass, styles.button)}>{m.close}</Popover.Close>
          </div>
        </Popover.Popup>
      </Popover.Positioner>
    </Popover.Portal>}</AnimatePresence>}
  </Popover.Root>
}
