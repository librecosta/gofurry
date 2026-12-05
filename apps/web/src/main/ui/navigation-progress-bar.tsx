import { useEffect } from 'react'
import { useRouterState } from '@tanstack/react-router'
import { animate, motion, useMotionValue } from 'motion/react'
import styles from './navigation-progress-bar.module.scss'

export function NavigationProgressBar() {
  const pending = useRouterState({
    select: state => state.status === 'pending' && state.resolvedLocation !== undefined
      && state.location.href !== state.resolvedLocation.href,
  })
  const scaleX = useMotionValue(0)
  const opacity = useMotionValue(0)

  useEffect(() => {
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)')
    if (pending) {
      scaleX.jump(0)
      opacity.jump(0)
      const stopMotion = () => {
        if (reduced.matches && opacity.get() > 0) scaleX.jump(Math.max(0.6, scaleX.get()))
      }
      const delay = window.setTimeout(() => {
        opacity.set(1)
        if (reduced.matches) scaleX.jump(0.6)
        else animate(scaleX, [0.08, 0.48, 0.92], { duration: 8, times: [0, 0.15, 1], ease: 'easeOut' })
      }, 150)
      reduced.addEventListener('change', stopMotion)
      return () => {
        window.clearTimeout(delay)
        reduced.removeEventListener('change', stopMotion)
        scaleX.stop()
      }
    }

    if (opacity.get() === 0) return
    if (reduced.matches) {
      scaleX.jump(1)
      opacity.jump(0)
      return
    }
    animate(scaleX, 1, { duration: 0.16, ease: 'easeOut' })
    animate(opacity, 0, { delay: 0.16, duration: 0.16 })
    return () => { scaleX.stop(); opacity.stop() }
  }, [pending, scaleX, opacity])

  return <motion.div aria-hidden="true" className={styles.bar} style={{ scaleX, opacity }} />
}
