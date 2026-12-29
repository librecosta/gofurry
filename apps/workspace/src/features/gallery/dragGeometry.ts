import type { Zone } from './folders/order'

// Keep the previous zone for two pixels at each seam.
export function zoneAt(y: number, height: number, previous?: Zone): Zone {
  const edge = height / 4
  if (y < edge + (previous === 'before' ? 2 : previous ? -2 : 0)) return 'before'
  if (y > height - edge + (previous === 'after' ? -2 : previous ? 2 : 0)) return 'after'
  return 'inside'
}

// CSS pixels per second, independent of the display refresh rate.
export function edgeSpeed(y: number, height: number) {
  const edge = Math.min(44, height / 2)
  if (edge <= 0 || y < 0 || y > height) return 0
  const distance = Math.min(y, height - y)
  if (distance >= edge) return 0
  return (y < height / 2 ? -1 : 1) * 720 * (1 - distance / edge) ** 2
}
