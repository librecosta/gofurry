import { useId, useRef, useState, type ComponentProps, type ReactElement, type ReactNode } from 'react'
import { Popover } from '@base-ui/react/popover'
import { Menu } from '@base-ui/react/menu'
import { ContextMenu } from '@base-ui/react/context-menu'
import { Tooltip } from '@base-ui/react/tooltip'
import { AnimatePresence, motion } from 'motion/react'
import { useStartMotion } from './motion'
import { cx } from '../styles/classes'
import styles from './overlays.module.scss'

export function StartPopoverPopup({ className, ...props }: Omit<ComponentProps<typeof Popover.Popup>, 'className' | 'render'> & { className?: string }) {
  const transition = useStartMotion()
  return <Popover.Popup {...props} className={cx(styles.menu, className)}
    render={<motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={transition} />} />
}

export function StartMenuPopup({ className, ...props }: Omit<ComponentProps<typeof Menu.Popup>, 'className' | 'render'> & { className?: string }) {
  const transition = useStartMotion()
  return <Menu.Popup {...props} className={cx(styles.menu, className)}
    render={<motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={transition} />} />
}

export function StartMenuItem({ className, tone, ...props }: Omit<ComponentProps<typeof Menu.Item>, 'className'> & { className?: string; tone?: 'danger' }) {
  return <Menu.Item {...props} className={cx(styles.menuItem, className)} data-tone={tone} />
}

export function StartMenuSeparator() {
  return <Menu.Separator className={styles.separator} />
}

export function StartContextMenu({ trigger, label, children }: { trigger: ReactElement; label: string; children: ReactNode }) {
  const [open, setOpen] = useState(false)
  const target = useRef<HTMLDivElement>(null)
  return <ContextMenu.Root open={open} onOpenChange={setOpen}>
    <ContextMenu.Trigger ref={target} render={trigger} aria-haspopup="menu" aria-keyshortcuts="Shift+F10 ContextMenu" onKeyDown={event => {
      if (event.key !== 'ContextMenu' && !(event.shiftKey && event.key === 'F10')) return
      event.preventDefault()
      const { left, bottom } = event.currentTarget.getBoundingClientRect()
      event.currentTarget.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: left, clientY: bottom }))
    }} />
    <AnimatePresence>{open && <ContextMenu.Portal keepMounted>
      <ContextMenu.Positioner className={styles.positioner} collisionPadding={8}>
        <StartMenuPopup aria-label={label} className={styles.context} finalFocus={() => target.current}>
          {children}
        </StartMenuPopup>
      </ContextMenu.Positioner>
    </ContextMenu.Portal>}</AnimatePresence>
  </ContextMenu.Root>
}

export function StartTooltip({ trigger, children, side = 'top', sideOffset = 6, disabled = false }: {
  sideOffset?: number; disabled?: boolean
  trigger: ReactElement<{ 'aria-describedby'?: string }>; children: ReactNode; side?: ComponentProps<typeof Tooltip.Positioner>['side']
}) {
  const [open, setOpen] = useState(false)
  const id = useId()
  const transition = useStartMotion(0.16)
  const description = trigger.props['aria-describedby']
  return <Tooltip.Root disabled={disabled} open={open && !disabled} onOpenChange={setOpen}>
    <Tooltip.Trigger render={trigger} aria-describedby={open ? [description, id].filter(Boolean).join(' ') : description} />
    <AnimatePresence>{open && !disabled && <Tooltip.Portal keepMounted>
      <Tooltip.Positioner side={side} sideOffset={sideOffset} collisionPadding={8} className={styles.tooltipPositioner}>
        <Tooltip.Popup id={id} role="tooltip" className={styles.tooltip} render={<motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={transition} />}>
          {children}
        </Tooltip.Popup>
      </Tooltip.Positioner>
    </Tooltip.Portal>}</AnimatePresence>
  </Tooltip.Root>
}
