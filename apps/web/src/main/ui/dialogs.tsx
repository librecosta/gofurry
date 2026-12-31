import { useRef, type ReactElement, type ReactNode } from 'react'
import { Dialog as BaseDialog } from '@base-ui/react/dialog'
import { XIcon } from '@phosphor-icons/react/dist/ssr/X'
import { AnimatePresence, motion, useIsPresent } from 'motion/react'
import { useMotionTiming } from '../../motion'
import { cx } from '../../styles/classes'
import { Button, IconButton } from './actions'
import { useOverlayState, type OverlayControl } from './overlay-motion'
import styles from './overlays.module.scss'

type DialogProps = {
  trigger?: ReactElement
  control?: OverlayControl
  title: ReactNode
  description?: string
  children?: ReactNode
  footer?: ReactNode
  closeLabel?: string
  size?: 'medium' | 'wide' | 'canvas'
  placement?: 'bottom'
  initialFocus?: BaseDialog.Popup.Props['initialFocus']
  finalFocus?: BaseDialog.Popup.Props['finalFocus']
}

export function Dialog(props: DialogProps) { return <Modal {...props} /> }

export function Sheet(props: Omit<DialogProps, 'size' | 'placement'>) { return <Modal {...props} sheet /> }

export const DialogClose = BaseDialog.Close

export function ConfirmDialog({ confirmLabel, cancelLabel, onConfirm, danger, ...props }:
  Omit<DialogProps, 'footer' | 'initialFocus'> & {
    confirmLabel: string; cancelLabel: string; onConfirm: () => void; danger?: boolean
  }) {
  const cancel = useRef<HTMLButtonElement>(null)
  return <Dialog {...props} initialFocus={cancel} footer={<>
    <DialogClose render={<Button ref={cancel} variant="secondary" />}>{cancelLabel}</DialogClose>
    <DialogClose render={<Button variant={danger ? 'danger' : 'primary'} onClick={onConfirm} />}>{confirmLabel}</DialogClose>
  </>} />
}

function Modal({ trigger, control, ...content }: DialogProps & { sheet?: boolean }) {
  const { open, actionsRef, onOpenChange, finishExit } = useOverlayState<BaseDialog.Root.Actions>(control)
  return <BaseDialog.Root open={open} actionsRef={actionsRef} onOpenChange={onOpenChange}>
    {trigger && <BaseDialog.Trigger render={trigger} />}
    <BaseDialog.Portal keepMounted className={styles.modalLayer}>
      <AnimatePresence onExitComplete={finishExit}>
        {open && <ModalSurface {...content} />}
      </AnimatePresence>
    </BaseDialog.Portal>
  </BaseDialog.Root>
}

function ModalSurface({ title, description, children, footer, closeLabel = 'Close', size, initialFocus, finalFocus, placement, sheet }: Omit<DialogProps, 'trigger' | 'control'> & { sheet?: boolean }) {
  const present = useIsPresent()
  const transition = useMotionTiming(0.2, [0.2, 0, 0.3, 1])
  const bottom = placement === 'bottom'
  const closed = sheet ? { x: '100%' } : bottom ? { y: '100%' } : { opacity: 0, y: 6 }
  const opened = sheet ? { x: 0 } : { opacity: 1, y: 0 }

  return <>
    <BaseDialog.Backdrop className={styles.backdrop} render={<motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={transition} />} />
    <div className={cx(styles.modalFrame, sheet && styles.sheetFrame, bottom && styles.bottomFrame)} inert={!present}>
      <BaseDialog.Popup data-field-surface="floating" data-size={size} initialFocus={initialFocus} finalFocus={finalFocus}
        className={cx(styles.surface, styles.modal, sheet && styles.sheet, bottom && styles.bottomSheet)}
        render={<motion.div initial={closed} animate={opened} exit={closed} transition={transition} />}>
        <header className={styles.modalHeader}>
          <BaseDialog.Title className={styles.modalTitle}>{title}</BaseDialog.Title>
          {description && <BaseDialog.Description className={styles.modalDescription}>{description}</BaseDialog.Description>}
          <DialogClose render={<IconButton aria-label={closeLabel} className={styles.modalClose}><XIcon /></IconButton>} />
        </header>
        {children != null && <div className={styles.modalBody}>{children}</div>}
        {footer != null && <footer className={styles.modalFooter}>{footer}</footer>}
      </BaseDialog.Popup>
    </div>
  </>
}
