import type { ReactElement } from 'react'
import { Tooltip as Base } from '@base-ui/react/tooltip'
import styles from './Tooltip.module.scss'

export function Tooltip({
  label,
  children,
  side = 'bottom',
}: {
  label: string
  children: ReactElement
  side?: Base.Positioner.Props['side']
}) {
  return (
    <Base.Root>
      <Base.Trigger render={children} delay={400} />
      <Base.Portal>
        <Base.Positioner side={side} sideOffset={8} collisionPadding={8} className={styles.layer}>
          <Base.Popup role="tooltip" className={styles.tip}>
            {label}
          </Base.Popup>
        </Base.Positioner>
      </Base.Portal>
    </Base.Root>
  )
}
