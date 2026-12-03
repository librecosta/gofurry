import type { ComponentProps } from 'react'
import { Popover } from '@base-ui/react/popover'
import { motion } from 'motion/react'
import { useStartMotion } from './motion'
import { cx } from '../../styles/classes'
import styles from './overlays.module.scss'

export function StartPopoverPopup({ className, ...props }: Omit<ComponentProps<typeof Popover.Popup>, 'className' | 'render'> & { className?: string }) {
  const transition = useStartMotion()
  return <Popover.Popup {...props} className={cx(styles.menu, className)}
    render={<motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={transition} />} />
}
