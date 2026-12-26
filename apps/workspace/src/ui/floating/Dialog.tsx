import { useRef } from 'react'
import { Button } from '../actions/Actions'
import { Modal, ModalClose, type ModalProps } from './Modal'
import styles from './Dialog.module.scss'

export const DialogClose = ModalClose
export type DialogProps = ModalProps

export function Dialog(props: DialogProps) {
  return <Modal {...props} />
}

export type ConfirmDialogProps = Pick<
  DialogProps,
  'trigger' | 'size' | 'description' | 'children' | 'initialFocus' | 'finalFocus' | 'disablePointerDismissal'
> & {
  title: string
  open: boolean
  onOpenChange: NonNullable<DialogProps['onOpenChange']>
  cancelLabel: string
  confirmLabel: string
  onConfirm: () => void
  danger?: boolean
  pending?: boolean
  error?: string
}

// The caller closes on success, so an async failure keeps the same draft and focus.
export function ConfirmDialog({
  cancelLabel,
  confirmLabel,
  danger,
  pending,
  error,
  onOpenChange,
  onConfirm,
  children,
  size = 'sm',
  initialFocus,
  ...props
}: ConfirmDialogProps) {
  const cancel = useRef<HTMLButtonElement>(null)
  return (
    <Modal
      {...props}
      alert={danger}
      size={size}
      initialFocus={danger ? cancel : (initialFocus ?? cancel)}
      onOpenChange={(next, details) => {
        if (!next && pending) return details.cancel()
        onOpenChange(next, details)
      }}
      footer={
        <>
          <DialogClose
            disabled={pending}
            render={
              <Button ref={cancel} variant="ghost">
                {cancelLabel}
              </Button>
            }
          />
          <Button
            variant="primary"
            tone={danger ? 'danger' : 'neutral'}
            loading={pending}
            onClick={event => {
              if (!pending && event.detail < 2) onConfirm()
            }}
          >
            {confirmLabel}
          </Button>
        </>
      }
    >
      {children || error ? (
        <>
          {children}
          {error && (
            <p role="alert" className={styles.error}>
              {error}
            </p>
          )}
        </>
      ) : null}
    </Modal>
  )
}
