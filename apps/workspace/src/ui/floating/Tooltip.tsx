import {
  cloneElement,
  useId,
  useState,
  type ComponentPropsWithRef,
  type ReactElement,
  type ReactNode,
} from 'react'
import { Tooltip as Base } from '@base-ui/react/tooltip'
import { Kbd } from '../components/Kbd'
import { floatingPosition } from './FloatingSurface'
import styles from './Floating.module.scss'

export const TooltipProvider = Base.Provider

type Content = { label: string; shortcut?: string; className?: string }

export function TooltipSurface({
  label,
  shortcut,
  className,
  id,
  ...props
}: Content & Omit<ComponentPropsWithRef<'div'>, 'children'>) {
  return (
    <div {...props} id={id} className={[styles.tip, className].filter(Boolean).join(' ')}>
      <span>{label}</span>
      {shortcut && <Kbd id={id && id + '-key'}>{shortcut}</Kbd>}
    </div>
  )
}

export type TooltipProps = Content & {
  side?: 'top' | 'bottom' | 'left' | 'right'
  children: ReactElement<{
    disabled?: boolean
    'aria-label'?: string
    'aria-describedby'?: string
    children?: ReactNode
  }>
}

export function Tooltip({ children, side = 'top', ...content }: TooltipProps) {
  const id = useId()
  const [open, setOpen] = useState(false)
  const trigger = children.props
  // A named icon already announces the label. Only describe additional information.
  const sameName = (trigger['aria-label'] ?? trigger.children) === content.label
  const description = sameName ? (content.shortcut ? id + '-key' : undefined) : id
  return (
    <Base.Root onOpenChange={setOpen} disabled={trigger.disabled}>
      <Base.Trigger
        delay={500}
        closeDelay={100}
        render={
          open && description
            ? cloneElement(children, {
                'aria-describedby': [trigger['aria-describedby'], description].filter(Boolean).join(' '),
              })
            : children
        }
      />
      <Base.Portal data-workspace-design="">
        <Base.Positioner {...floatingPosition} side={side}>
          <Base.Popup role="tooltip" id={id} render={<TooltipSurface {...content} />} />
        </Base.Positioner>
      </Base.Portal>
    </Base.Root>
  )
}
