import { useReducedMotion } from 'motion/react'

export function useMotionTiming(seconds: number, ease: [number, number, number, number]) {
  const reduced = useReducedMotion()
  return { duration: reduced ? 0 : seconds, ease }
}
