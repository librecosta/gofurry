import { Popover as Base } from '@base-ui/react/popover'
import { XIcon } from '@phosphor-icons/react/dist/csr/X'
import { useId, useRef, type ReactElement, type ReactNode, type RefObject } from 'react'
import { IconButton } from '../actions/Actions'
import { FloatingSurface, floatingPosition } from './FloatingSurface'
import styles from './Popover.module.scss'

export const PopoverClose = Base.Close

export type PopoverProps = Pick<
  Base.Root.Props,
  'open' | 'defaultOpen' | 'onOpenChange' | 'onOpenChangeComplete'
> &
  Pick<Base.Positioner.Props, 'side' | 'align'> &
  Pick<Base.Popup.Props, 'initialFocus' | 'onKeyDownCapture'> &
  (
    | {
        trigger: ReactElement<{ id?: string; disabled?: boolean; loading?: boolean }>
        anchor?: never
      }
    | {
        // A command can open a controlled panel anchored to its originating menu button.
        anchor: RefObject<HTMLButtonElement | null>
        trigger?: never
        open: boolean
      }
  ) & {
    description?: string
    headerActions?: ReactNode
    closeLabel?: string
    size?: 'sm' | 'md' | 'lg'
    width?: number
    className?: string
    children: ReactNode
    footer?: ReactNode
  } & ({ title: string; 'aria-label'?: never } | { title?: never; 'aria-label': string })

export function Popover({
  trigger,
  anchor: externalAnchor,
  open,
  defaultOpen,
  onOpenChange,
  onOpenChangeComplete,
  side = 'bottom',
  align = 'start',
  initialFocus,
  title,
  'aria-label': name,
  description,
  headerActions,
  onKeyDownCapture,
  closeLabel,
  size = 'md',
  width,
  className,
  children,
  footer,
}: PopoverProps) {
  const id = useId()
  const triggerId = trigger && (trigger.props.id ?? id)
  const opener = useRef<HTMLButtonElement>(null)
  const anchor = externalAnchor ?? opener
  const panel = useRef<HTMLDivElement>(null)
  const disabled = trigger?.props.disabled || trigger?.props.loading
  if (!(title ?? name)?.trim()) throw new Error('Popover requires a title or accessible name')
  return (
    <Base.Root
      modal={false}
      open={open}
      defaultOpen={defaultOpen}
      onOpenChangeComplete={onOpenChangeComplete}
      defaultTriggerId={triggerId}
      onOpenChange={(next, details) => {
        // Hovered tooltips listen for Escape separately from the Base UI menu tree.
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
      {trigger && <Base.Trigger ref={opener} id={triggerId} render={trigger} disabled={disabled} />}
      <Base.Portal data-workspace-design="">
        <Base.Positioner {...floatingPosition} anchor={externalAnchor} side={side} align={align}>
          <Base.Popup
            ref={panel}
            onKeyDownCapture={onKeyDownCapture}
            aria-label={name}
            initialFocus={initialFocus ?? (type => (type === 'keyboard' ? true : panel.current))}
            finalFocus={() => {
              // A default-open panel has no preceding trigger press. Respect a new outside focus target.
              const active = document.activeElement
              if (active !== document.body && !panel.current?.contains(active)) return false
              return anchor.current ?? false
            }}
            className={[styles.panel, className].filter(Boolean).join(' ')}
            data-size={size}
            style={width === undefined ? undefined : { inlineSize: width }}
            render={<FloatingSurface />}
          >
            {(title || description || headerActions || closeLabel) && (
              <div className={styles.header}>
                {(title || description) && (
                  <div className={styles.heading}>
                    {title && <Base.Title className={styles.title}>{title}</Base.Title>}
                    {description && (
                      <Base.Description className={styles.description}>{description}</Base.Description>
                    )}
                  </div>
                )}
                {headerActions}
                {closeLabel && (
                  <Base.Close
                    render={
                      <IconButton size="xs" aria-label={closeLabel}>
                        <XIcon />
                      </IconButton>
                    }
                  />
                )}
              </div>
            )}
            <div className={styles.body}>{children}</div>
            {footer && <div className={styles.footer}>{footer}</div>}
          </Base.Popup>
        </Base.Positioner>
      </Base.Portal>
    </Base.Root>
  )
}
