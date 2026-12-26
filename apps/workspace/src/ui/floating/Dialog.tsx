import { AlertDialog } from '@base-ui/react/alert-dialog'
import { Dialog as Base } from '@base-ui/react/dialog'
import { XIcon } from '@phosphor-icons/react/dist/csr/X'
import { useId, useRef, type ReactElement, type ReactNode } from 'react'
import { Button, IconButton } from '../actions/Actions'
import { ActionRow } from '../actions/ActionRow'
import styles from './Dialog.module.scss'

export const DialogClose = Base.Close

export type DialogProps = Pick<
  Base.Root.Props,
  'open' | 'defaultOpen' | 'onOpenChange' | 'onOpenChangeComplete' | 'disablePointerDismissal'
> &
  Pick<Base.Popup.Props, 'initialFocus' | 'finalFocus'> & {
    trigger?: ReactElement<{ id?: string; disabled?: boolean; loading?: boolean }>
    description?: string
    closeLabel?: string
    size?: 'sm' | 'md' | 'lg' | 'xl'
    width?: number
    children?: ReactNode
    footer?: ReactNode
    backdropClassName?: string
  } & ({ title: string; 'aria-label'?: never } | { title?: never; 'aria-label': string })

export function Dialog(props: DialogProps) {
  return <Modal {...props} />
}

// AlertDialog shares the portal, popup and close parts with Dialog.
function Modal({
  alert,
  trigger,
  title,
  'aria-label': name,
  description,
  closeLabel,
  children,
  footer,
  initialFocus,
  finalFocus,
  size = 'md',
  width,
  backdropClassName,
  onOpenChange,
  ...root
}: DialogProps & { alert?: boolean }) {
  const Root = alert ? AlertDialog.Root : Base.Root
  const id = useId()
  const triggerId = trigger && (trigger.props.id ?? id)
  const opener = useRef<HTMLButtonElement>(null)
  const panel = useRef<HTMLDivElement>(null)
  if (!(title ?? name)?.trim()) throw new Error('Dialog requires a title or accessible name')
  return (
    <Root
      {...root}
      defaultTriggerId={triggerId}
      onOpenChange={(next, details) => {
        // A hovered Tooltip listens for Escape outside the Dialog's dismiss tree.
        if (
          details.reason === 'escape-key' &&
          panel.current?.querySelector('[data-base-ui-tooltip-trigger][data-popup-open]')
        ) {
          details.cancel()
          details.allowPropagation()
          return
        }
        onOpenChange?.(next, details)
      }}
    >
      {trigger && (
        <Base.Trigger
          ref={opener}
          id={triggerId}
          disabled={trigger.props.disabled || trigger.props.loading}
          render={trigger}
        />
      )}
      <Base.Portal data-workspace-design="" className={styles.layer}>
        <Base.Backdrop className={[styles.backdrop, backdropClassName].filter(Boolean).join(' ')} />
        <Base.Viewport className={styles.viewport}>
          <Base.Popup
            ref={panel}
            className={styles.panel}
            aria-label={name}
            aria-modal="true"
            data-surface="elevated"
            data-size={size}
            initialFocus={initialFocus}
            finalFocus={finalFocus ?? (trigger ? opener : undefined)}
            style={width === undefined ? undefined : { inlineSize: width }}
          >
            {(title || description || closeLabel) && (
              <div className={styles.header}>
                {(title || description) && (
                  <div className={styles.heading}>
                    {title && <Base.Title className={styles.title}>{title}</Base.Title>}
                    {description && (
                      <Base.Description className={styles.description}>{description}</Base.Description>
                    )}
                  </div>
                )}
                {closeLabel && (
                  <Base.Close
                    render={
                      <IconButton className={styles.close} size="xs" aria-label={closeLabel}>
                        <XIcon />
                      </IconButton>
                    }
                  />
                )}
              </div>
            )}
            {children != null && children !== false && <div className={styles.body}>{children}</div>}
            {footer && <ActionRow className={styles.footer}>{footer}</ActionRow>}
          </Base.Popup>
        </Base.Viewport>
      </Base.Portal>
    </Root>
  )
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
