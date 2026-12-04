import type { ComponentProps } from 'react'
import { CircleNotchIcon } from '@phosphor-icons/react/dist/ssr/CircleNotch'
import { motion } from 'motion/react'
import { useStartMotion } from './motion'
import { cx } from '../../styles/classes'
import styles from './feedback.module.scss'

export function StartNotice({ className, ...props }: ComponentProps<'p'>) {
  return <p role="status" {...props} className={cx(styles.notice, className)} />
}

export function StartSpinner({ size = 17 }: { size?: number }) {
  const { duration } = useStartMotion(0.85)
  return <motion.span aria-hidden="true" className={styles.spinner} animate={{ rotate: duration ? 360 : 0 }}
    transition={{ duration, ease: 'linear', repeat: duration ? Infinity : 0 }}>
    <CircleNotchIcon size={size} />
  </motion.span>
}

export function StartSkeleton({ className }: { className?: string }) {
  return <div aria-hidden="true" className={cx(styles.skeleton, className)} />
}

export function StartEmptyState({ className, ...props }: ComponentProps<'p'>) {
  return <p role="status" {...props} className={className} />
}

export function StartProgress({ className, ...props }: ComponentProps<'progress'>) {
  return <progress {...props} className={cx(styles.progress, className)} />
}
