import type { ComponentProps } from 'react'
import { Popover } from '@base-ui/react/popover'
import { Menu } from '@base-ui/react/menu'
import { motion } from 'motion/react'
import { useStartMotion } from './motion'
import { cx } from '../../styles/classes'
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

export function StartMenuItem({ className, ...props }: Omit<ComponentProps<typeof Menu.Item>, 'className'> & { className?: string }) {
  return <Menu.Item {...props} className={cx(styles.menuItem, className)} />
}
