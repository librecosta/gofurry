import { useLayoutEffect, useRef } from 'react'
import styles from './NavigationProgress.module.scss'

// The caller owns the active navigation. The indicator never observes individual requests.
export function NavigationProgress({
  pending,
  contained = false,
  reducedMotion = false,
}: {
  pending: boolean
  contained?: boolean
  reducedMotion?: boolean
}) {
  const ref = useRef<HTMLDivElement>(null)
  useLayoutEffect(() => {
    const bar = ref.current!
    const reduced = matchMedia('(prefers-reduced-motion: reduce)')
    let animation: Animation | undefined
    let delay: number | undefined

    function hide() {
      bar.hidden = true
      animation?.cancel()
      bar.style.transform = ''
    }
    function run() {
      bar.hidden = false
      if (reduced.matches || reducedMotion) {
        animation?.cancel()
        bar.style.transform = 'scaleX(0.6)'
        return
      }
      animation = bar.animate(
        [
          { transform: 'scaleX(0.08)', easing: 'ease-out' },
          { transform: 'scaleX(0.48)', offset: 0.15, easing: 'ease-out' },
          { transform: 'scaleX(0.92)' },
        ],
        { duration: 8000, fill: 'forwards' },
      )
    }
    function finish() {
      if (reduced.matches || reducedMotion) {
        hide()
        return
      }
      animation = bar.animate(
        [
          { transform: bar.style.transform, opacity: 1, easing: 'ease-out' },
          { transform: 'scaleX(1)', opacity: 1, offset: 0.5 },
          { transform: 'scaleX(1)', opacity: 0 },
        ],
        { duration: 300, fill: 'forwards' },
      )
      animation.onfinish = hide
    }
    function motionChanged() {
      if (bar.hidden) return
      animation?.cancel()
      if (pending) run()
      else hide()
    }
    if (pending) {
      if (bar.hidden) delay = window.setTimeout(run, 150)
      else run()
    } else if (!bar.hidden) finish()
    reduced.addEventListener('change', motionChanged)
    return () => {
      clearTimeout(delay)
      reduced.removeEventListener('change', motionChanged)
      if (animation) {
        animation.onfinish = null
        if (!bar.hidden) bar.style.transform = getComputedStyle(bar).transform
        animation.cancel()
      }
    }
  }, [pending, reducedMotion])
  return <div ref={ref} className={styles.bar} data-contained={contained} aria-hidden="true" hidden />
}
