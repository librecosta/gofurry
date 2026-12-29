import { AlertDialog } from '@base-ui/react/alert-dialog'
import { Dialog as Base } from '@base-ui/react/dialog'
import { XIcon } from '@phosphor-icons/react/dist/csr/X'
import { useId, useRef, type HTMLAttributes, type ReactElement, type ReactNode, type RefObject } from 'react'
import { IconButton } from '../actions/Actions'
import { ActionRow } from '../actions/ActionRow'
import styles from './Modal.module.scss'

export const ModalClose = Base.Close

export type ModalProps = Pick<
  Base.Root.Props,
  'open' | 'defaultOpen' | 'onOpenChange' | 'onOpenChangeComplete' | 'disablePointerDismissal'
> &
  Pick<Base.Popup.Props, 'initialFocus' | 'finalFocus'> & {
    dropHandlers?: Pick<
      HTMLAttributes<HTMLDivElement>,
      'onDragEnter' | 'onDragOver' | 'onDragLeave' | 'onDrop'
    >
    ref?: RefObject<HTMLDivElement | null>
    trigger?: ReactElement<{ id?: string; disabled?: boolean; loading?: boolean }>
    description?: string
    closeLabel?: string
    size?: 'sm' | 'md' | 'lg' | 'xl'
    width?: number
    children?: ReactNode
    footer?: ReactNode
  } & ({ title: string; 'aria-label'?: never } | { title?: never; 'aria-label': string })

// AlertDialog shares the portal, popup and close parts with Dialog.
export function Modal({
  ref,
  dropHandlers,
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
  side,
  onOpenChange,
  ...root
}: ModalProps & { alert?: boolean; side?: 'left' | 'right' }) {
  const Root = alert ? AlertDialog.Root : Base.Root
  const id = useId()
  const triggerId = trigger && (trigger.props.id ?? id)
  const opener = useRef<HTMLButtonElement>(null)
  const local = useRef<HTMLDivElement>(null)
  const panel = ref ?? local
  if (!(title ?? name)?.trim()) throw new Error('A modal requires a title or accessible name')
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
        <Base.Backdrop className={styles.backdrop} />
        <Base.Viewport
          className={side ? styles.edge : styles.center}
          data-side={side}
          data-size={size}
          style={side && width !== undefined ? { inlineSize: width } : undefined}
        >
          <Base.Popup
            {...dropHandlers}
            ref={panel}
            className={styles.panel}
            aria-label={name}
            aria-modal="true"
            data-surface="elevated"
            data-size={size}
            initialFocus={initialFocus ?? (side && !closeLabel ? () => panel.current : undefined)}
            finalFocus={finalFocus ?? (trigger ? opener : undefined)}
            style={!side && width !== undefined ? { inlineSize: width } : undefined}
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
