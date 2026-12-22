import { Dialog } from '@base-ui/react/dialog'
import { XIcon } from '@phosphor-icons/react/dist/csr/X'
import { AnimatePresence, motion } from 'motion/react'
import type { LinkDialogProps } from '@gofurry/browser/external-links'
import { cx } from './styles/classes'
import { StartCheckbox } from './ui/choice'
import { useStartMotion } from './ui/motion'
import overlay from './ui/overlays.module.scss'
import controls from './ui/controls.module.scss'
import styles from './link-dialog.module.scss'

export function StartLinkDialog({ text, open, warning, checked, setChecked, error, cancel, trigger, close, disable, confirm }: LinkDialogProps) {
  const transition = useStartMotion()
  const action = cx(controls.glass, styles.action)
  return <Dialog.Root open={open} onOpenChange={value => { if (!value) close() }}>
    <AnimatePresence>{open && <Dialog.Portal keepMounted>
      <Dialog.Backdrop className={cx(overlay.backdrop, styles.backdrop)}
        render={<motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={transition} />} />
      <Dialog.Popup className={cx(overlay.popup, styles.popup)} initialFocus={cancel} finalFocus={() => trigger.current ?? true}
        render={<motion.div initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: 6 }} transition={transition} />}>
        <div className={overlay.heading}>
          <Dialog.Title className={overlay.title}>{warning ? text.title : text.disable}</Dialog.Title>
          <Dialog.Close aria-label={text.close} className={cx(controls.glass, overlay.close)}><XIcon size={18} aria-hidden /></Dialog.Close>
        </div>
        {warning ? <>
          <div dir="ltr" className={styles.address}><strong>{warning.url.hostname}</strong><span>{warning.url.href}</span></div>
          <Dialog.Description>{text.notice}</Dialog.Description>
          <button type="button" className={action} onClick={disable}>{text.disable}</button>
        </> : <>
          <Dialog.Description>{text.change}</Dialog.Description>
          <p>{text.risk}</p>
          <label className={styles.choice}><StartCheckbox checked={checked} onCheckedChange={setChecked} />{text.accept}</label>
          {error && <p role="alert">{text.error}</p>}
        </>}
        <div className={styles.actions}>
          <Dialog.Close ref={cancel} className={action}>{text.cancel}</Dialog.Close>
          {warning ? <a className={action} {...warning.visit}
            data-quick-name={warning.source.dataset.quickName ?? warning.source.textContent?.trim()}
            data-quick-ignore={warning.source.dataset.quickIgnore}>{text.visit}</a>
            : <button className={action} type="button" disabled={!checked} onClick={confirm}>{text.confirm}</button>}
        </div>
      </Dialog.Popup>
    </Dialog.Portal>}</AnimatePresence>
  </Dialog.Root>
}
