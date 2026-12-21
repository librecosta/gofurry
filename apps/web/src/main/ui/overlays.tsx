import { useId, type CSSProperties, type ReactElement, type ReactNode } from 'react'
import { Menu as BaseMenu } from '@base-ui/react/menu'
import { Popover as BasePopover } from '@base-ui/react/popover'
import { Tooltip as BaseTooltip } from '@base-ui/react/tooltip'
import { CheckIcon } from '@phosphor-icons/react/dist/ssr/Check'
import { AnimatePresence, motion, useIsPresent } from 'motion/react'
import { cx } from '../../styles/classes'
import { useOverlayMotion, useOverlayState, type OverlayControl } from './overlay-motion'
import styles from './overlays.module.scss'

type TriggeredOverlay = { trigger: ReactElement; children: ReactNode }

export function DropdownMenu({ trigger, children, align = 'end' }: TriggeredOverlay & { align?: 'start' | 'center' | 'end' }) {
  const { open, actionsRef, onOpenChange, finishExit } = useOverlayState<BaseMenu.Root.Actions>()
  return <BaseMenu.Root open={open} actionsRef={actionsRef} onOpenChange={onOpenChange} modal={false}>
    <BaseMenu.Trigger render={trigger} />
    <BaseMenu.Portal keepMounted>
      <AnimatePresence onExitComplete={finishExit}>
        {open && <MenuSurface align={align}>{children}</MenuSurface>}
      </AnimatePresence>
    </BaseMenu.Portal>
  </BaseMenu.Root>
}

function MenuSurface({ align, children }: { align: 'start' | 'center' | 'end'; children: ReactNode }) {
  const present = useIsPresent()
  const animation = useOverlayMotion()
  return <BaseMenu.Positioner align={align} sideOffset={4} collisionPadding={8} inert={!present}
    className={cx(styles.positioner, styles.menuPositioner)}>
    <BaseMenu.Popup className={cx(styles.surface, styles.options, styles.menu)} render={<motion.div {...animation} />}>
      {children}
    </BaseMenu.Popup>
  </BaseMenu.Positioner>
}

export function MenuItem({ children, icon, tone, ...props }: Omit<BaseMenu.Item.Props, 'className' | 'render'> & {
  icon?: ReactNode; tone?: 'danger'
}) {
  return <BaseMenu.Item {...props} className={styles.option} data-tone={tone}>
    {icon && <span className={styles.optionIcon} aria-hidden="true">{icon}</span>}
    <span className={styles.optionLabel}>{children}</span>
  </BaseMenu.Item>
}

export function MenuCheckboxItem({ children, ...props }: Omit<BaseMenu.CheckboxItem.Props, 'className' | 'render'>) {
  return <BaseMenu.CheckboxItem {...props} className={styles.option}>
    <BaseMenu.CheckboxItemIndicator className={styles.optionIcon}><CheckIcon size={16} aria-hidden="true" /></BaseMenu.CheckboxItemIndicator>
    <span className={styles.optionLabel}>{children}</span>
  </BaseMenu.CheckboxItem>
}

export function MenuRadioItem({ children, ...props }: Omit<BaseMenu.RadioItem.Props, 'className' | 'render'>) {
  return <BaseMenu.RadioItem {...props} className={styles.option}>
    <BaseMenu.RadioItemIndicator className={styles.optionIcon}><CheckIcon size={16} aria-hidden="true" /></BaseMenu.RadioItemIndicator>
    <span className={styles.optionLabel}>{children}</span>
  </BaseMenu.RadioItem>
}

export const MenuRadioGroup = BaseMenu.RadioGroup

export function MenuSeparator() {
  return <BaseMenu.Separator className={styles.separator} />
}

type PopoverProps = TriggeredOverlay & {
  title: string
  description?: string
  width?: number
  positionMethod?: BasePopover.Positioner.Props['positionMethod']
  align?: BasePopover.Positioner.Props['align']
  sideOffset?: BasePopover.Positioner.Props['sideOffset']
  lang?: string
}

export function Popover({ trigger, control, ...content }: PopoverProps & { control?: OverlayControl }) {
  const { open, actionsRef, onOpenChange, finishExit } = useOverlayState<BasePopover.Root.Actions>(control)
  return <BasePopover.Root open={open} actionsRef={actionsRef} onOpenChange={onOpenChange}>
    <BasePopover.Trigger render={trigger} />
    <BasePopover.Portal keepMounted>
      <AnimatePresence onExitComplete={finishExit}>
        {open && <PopoverSurface {...content} />}
      </AnimatePresence>
    </BasePopover.Portal>
  </BasePopover.Root>
}

function PopoverSurface({ title, description, width, positionMethod, align = 'start', sideOffset = 6, lang, children }: Omit<PopoverProps, 'trigger'>) {
  const present = useIsPresent()
  const animation = useOverlayMotion()
  return <BasePopover.Positioner positionMethod={positionMethod} align={align} sideOffset={sideOffset} collisionPadding={8} inert={!present}
    className={cx(styles.positioner, styles.popoverPositioner)} style={width ? { '--popover-width': width + 'px' } as CSSProperties : undefined}>
    <BasePopover.Popup lang={lang} data-field-surface="floating" className={cx(styles.surface, styles.popover)} render={<motion.div {...animation} />}>
      <BasePopover.Title className={styles.popoverTitle}>{title}</BasePopover.Title>
      {description && <BasePopover.Description className={styles.popoverDescription}>{description}</BasePopover.Description>}
      {children}
    </BasePopover.Popup>
  </BasePopover.Positioner>
}

export function Tooltip({ trigger, children, side = 'top' }: {
  trigger: ReactElement<{ 'aria-describedby'?: string }>; children: ReactNode; side?: BaseTooltip.Positioner.Props['side']
}) {
  const { open, actionsRef, onOpenChange, finishExit } = useOverlayState<BaseTooltip.Root.Actions>()
  const id = useId()
  const description = trigger.props['aria-describedby']
  return <BaseTooltip.Root open={open} actionsRef={actionsRef} onOpenChange={onOpenChange}>
    <BaseTooltip.Trigger render={trigger} delay={400} aria-describedby={open ? [description, id].filter(Boolean).join(' ') : description} />
    <BaseTooltip.Portal keepMounted>
      <AnimatePresence onExitComplete={finishExit}>
        {open && <TooltipSurface id={id} side={side}>{children}</TooltipSurface>}
      </AnimatePresence>
    </BaseTooltip.Portal>
  </BaseTooltip.Root>
}

function TooltipSurface({ id, side, children }: { id: string; side: BaseTooltip.Positioner.Props['side']; children: ReactNode }) {
  const present = useIsPresent()
  const animation = useOverlayMotion()
  return <BaseTooltip.Positioner side={side} sideOffset={6} collisionPadding={8} inert={!present} className={styles.tooltipPositioner}>
    <BaseTooltip.Popup id={id} role="tooltip" className={styles.tooltip} render={<motion.div {...animation} />}>{children}</BaseTooltip.Popup>
  </BaseTooltip.Positioner>
}
