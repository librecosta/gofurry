import { Menu as Base } from '@base-ui/react/menu'
import { ContextMenu as Context } from '@base-ui/react/context-menu'
import { CaretRightIcon } from '@phosphor-icons/react/dist/csr/CaretRight'
import { CheckIcon } from '@phosphor-icons/react/dist/csr/Check'
import {
  useRef,
  useEffect,
  useState,
  type ComponentPropsWithRef,
  type ReactElement,
  type ReactNode,
  type Ref,
} from 'react'
import { FloatingSurface, floatingPosition } from './FloatingSurface'
import styles from './Menu.module.scss'

type PanelProps = { label: string; children: ReactNode; className?: string; keepMounted?: boolean }
type OpenProps = Pick<Base.Root.Props, 'open' | 'defaultOpen' | 'onOpenChange' | 'onOpenChangeComplete'>
export type MenuProps = PanelProps &
  OpenProps &
  Pick<Base.Popup.Props, 'finalFocus'> & {
    trigger: ReactElement<{ disabled?: boolean }>
    align?: Base.Positioner.Props['align']
  }

// ContextMenu shares Menu's portal, positioner and popup, with its own pointer anchor.
export function MenuPopup({
  anchor,
  finalFocus,
  label,
  children,
  className,
  keepMounted,
  align = 'start',
  nested,
  context,
}: PanelProps & {
  align?: MenuProps['align']
  anchor?: Base.Positioner.Props['anchor']
  finalFocus?: Base.Popup.Props['finalFocus']
  nested?: boolean
  context?: boolean
}) {
  return (
    <Base.Portal
      keepMounted={keepMounted}
      data-workspace-design=""
      className={context ? styles.contextPortal : undefined}
    >
      {/* The submenu anchor is the inset row. Allow for its parent panel's padding. */}
      <Base.Positioner
        {...floatingPosition}
        align={align}
        anchor={anchor}
        collisionAvoidance={context ? { side: 'flip', align: 'flip' } : undefined}
        sideOffset={nested ? 8 : context ? 2 : floatingPosition.sideOffset}
      >
        <Base.Popup
          finalFocus={finalFocus}
          aria-label={label}
          aria-labelledby={undefined}
          render={<FloatingSurface className={[styles.panel, className].filter(Boolean).join(' ')} />}
        >
          {children}
        </Base.Popup>
      </Base.Positioner>
    </Base.Portal>
  )
}

export function Menu({
  trigger,
  open,
  defaultOpen,
  onOpenChange,
  onOpenChangeComplete,
  ...panel
}: MenuProps) {
  return (
    <Base.Root
      modal={false}
      open={open}
      defaultOpen={defaultOpen}
      onOpenChange={onOpenChange}
      onOpenChangeComplete={onOpenChangeComplete}
    >
      <Base.Trigger disabled={trigger.props.disabled} render={trigger} />
      <MenuPopup {...panel} />
    </Base.Root>
  )
}

type Row = { label: string; icon?: ReactElement; shortcut?: string }
export type MenuItemProps = Row &
  Pick<Base.Item.Props, 'disabled' | 'onClick' | 'closeOnClick' | 'id'> & {
    tone?: 'neutral' | 'danger'
    ref?: Ref<HTMLDivElement>
  }

function MenuRow({
  label,
  icon,
  shortcut,
  tone,
  branch,
  children,
  ...props
}: ComponentPropsWithRef<'div'> &
  Row & {
    tone?: MenuItemProps['tone']
    branch?: boolean
  }) {
  return (
    <div {...props} className={styles.item} data-tone={tone}>
      {icon && (
        <span className={styles.icon} aria-hidden="true">
          {icon}
        </span>
      )}
      <span className={styles.text}>{label}</span>
      {shortcut && (
        <span className={styles.shortcut} aria-hidden="true">
          {shortcut}
        </span>
      )}
      {branch && <CaretRightIcon className={styles.arrow} aria-hidden="true" />}
      {children}
    </div>
  )
}

export function MenuItem({ label, icon, shortcut, tone, ...props }: MenuItemProps) {
  return (
    <Base.Item
      {...props}
      label={label}
      render={<MenuRow label={label} icon={icon} shortcut={shortcut} tone={tone} />}
    />
  )
}

export function MenuLinkItem({
  label,
  icon,
  ...props
}: Pick<Base.LinkItem.Props, 'aria-label' | 'href' | 'target' | 'download' | 'onClick'> & Pick<Row, 'label' | 'icon'>) {
  return (
    <Base.LinkItem {...props} className={styles.item} label={label} closeOnClick>
      {icon && (
        <span className={styles.icon} aria-hidden="true">
          {icon}
        </span>
      )}
      <span className={styles.text}>{label}</span>
    </Base.LinkItem>
  )
}

export const MenuGroup = Base.Group
export const MenuRadioGroup = Base.RadioGroup

export function MenuLabel({ children }: { children: string }) {
  return <Base.GroupLabel className={styles.label}>{children}</Base.GroupLabel>
}

export function MenuSeparator() {
  return <Base.Separator className={styles.separator} />
}

type OptionProps = Omit<MenuItemProps, 'tone'>
export function MenuRadioItem({
  label,
  icon,
  shortcut,
  closeOnClick = true,
  ...props
}: OptionProps & { value: string }) {
  return (
    <Base.RadioItem
      {...props}
      label={label}
      closeOnClick={closeOnClick}
      render={<MenuRow label={label} icon={icon} shortcut={shortcut} />}
    >
      <Base.RadioItemIndicator className={styles.check} keepMounted>
        <CheckIcon aria-hidden="true" />
      </Base.RadioItemIndicator>
    </Base.RadioItem>
  )
}

export function MenuCheckboxItem({
  label,
  icon,
  shortcut,
  ...props
}: OptionProps & Pick<Base.CheckboxItem.Props, 'checked' | 'defaultChecked' | 'onCheckedChange'>) {
  return (
    <Base.CheckboxItem
      {...props}
      label={label}
      render={<MenuRow label={label} icon={icon} shortcut={shortcut} />}
    >
      <Base.CheckboxItemIndicator className={styles.check} keepMounted>
        <CheckIcon aria-hidden="true" />
      </Base.CheckboxItemIndicator>
    </Base.CheckboxItem>
  )
}

export function Submenu({
  label,
  icon,
  disabled,
  keepMounted,
  children,
  className,
}: PanelProps & Pick<MenuItemProps, 'icon' | 'disabled'>) {
  // Hover mode in Base UI ignores mouse presses. Only defer hover so a click can commit it immediately.
  const [open, setOpen] = useState(false)
  const pending = useRef<number>(undefined)
  function cancelHover() {
    window.clearTimeout(pending.current)
    pending.current = undefined
  }
  useEffect(() => cancelHover, [])
  return (
    <Base.SubmenuRoot
      open={open}
      onOpenChange={(next, details) => {
        cancelHover()
        if (next && details.reason === 'trigger-hover') {
          pending.current = window.setTimeout(() => {
            pending.current = undefined
            setOpen(true)
          }, 150)
        } else setOpen(next)
      }}
    >
      <Base.SubmenuTrigger
        disabled={disabled}
        label={label}
        delay={0}
        onMouseLeave={cancelHover}
        onMouseDown={event => {
          if (event.button === 0 && pending.current !== undefined) {
            cancelHover()
            setOpen(true)
          }
        }}
        closeDelay={100}
        render={<MenuRow label={label} icon={icon} branch />}
      />
      <MenuPopup nested keepMounted={keepMounted} label={label} className={className}>
        {children}
      </MenuPopup>
    </Base.SubmenuRoot>
  )
}

function isEditor(target: EventTarget) {
  return (
    target instanceof Element &&
    ((target instanceof HTMLElement && target.isContentEditable) ||
      !!target.closest('input, textarea, select, [role="textbox"]'))
  )
}

export type ContextMenuProps = PanelProps &
  Pick<Base.Popup.Props, 'finalFocus'> &
  Pick<Context.Root.Props, 'open' | 'defaultOpen' | 'onOpenChange'> & {
    trigger: ReactElement
  }

export function ContextMenu({ trigger, open, defaultOpen, onOpenChange, ...panel }: ContextMenuProps) {
  return (
    <Context.Root open={open} defaultOpen={defaultOpen} onOpenChange={onOpenChange}>
      <Context.Trigger
        render={trigger}
        tabIndex={0}
        aria-haspopup="menu"
        onKeyDown={event => {
          const target = event.currentTarget
          if (
            event.target !== target ||
            isEditor(target) ||
            event.defaultPrevented ||
            event.repeat ||
            event.altKey ||
            event.metaKey ||
            event.ctrlKey
          )
            return
          if (event.key !== 'ContextMenu' && !(event.shiftKey && event.key === 'F10')) return
          // Base UI anchors to the contextmenu event. Some engines omit it for keyboard input.
          event.preventDefault()
          event.stopPropagation()
          const rect = target.getBoundingClientRect()
          target.dispatchEvent(
            new MouseEvent('contextmenu', {
              bubbles: true,
              cancelable: true,
              clientX: rect.left + rect.width / 2,
              clientY: rect.top + rect.height / 2,
            }),
          )
        }}
        onContextMenu={event => {
          if (event.defaultPrevented || isEditor(event.target)) {
            // Base UI also listens on the document. Let the browser handle editing.
            event.preventBaseUIHandler()
            event.stopPropagation()
            return
          }
          event.currentTarget.focus({ preventScroll: true })
        }}
        onTouchStart={event => {
          if (isEditor(event.target)) {
            event.preventBaseUIHandler()
            event.stopPropagation()
          }
        }}
      />
      <MenuPopup context {...panel} />
    </Context.Root>
  )
}
