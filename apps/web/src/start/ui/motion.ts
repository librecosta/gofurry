import { useMotionTiming } from '../../motion'

const easing: [number, number, number, number] = [0.22, 1, 0.36, 1]

export function useStartMotion(seconds = 0.42) {
  return useMotionTiming(seconds, easing)
}
