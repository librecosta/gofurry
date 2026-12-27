export function progressValue(value: number, max = 100) {
  if (!Number.isFinite(max) || max <= 0) return { value: 0, max: 100, ratio: 0 }
  const current = Number.isFinite(value) ? Math.min(max, Math.max(0, value)) : 0
  return { value: current, max, ratio: current / max }
}

export type UsageTone = 'normal' | 'warning' | 'critical' | 'full'

export function usageValues(used: number, reserved: number, limit: number | null) {
  if (
    limit === null ||
    !Number.isFinite(limit) ||
    limit <= 0 ||
    !Number.isFinite(used) ||
    used < 0 ||
    !Number.isFinite(reserved) ||
    reserved < 0
  )
    return null
  // Preserve the original amounts for text. Only the meter is capped.
  const total = used + reserved
  const occupied = Math.min(total, limit)
  const ratio = occupied / limit
  const tone: UsageTone =
    ratio >= 1 ? 'full' : ratio >= 0.95 ? 'critical' : ratio >= 0.8 ? 'warning' : 'normal'
  const usedRatio = Math.min(used, limit) / limit
  return {
    used,
    reserved,
    limit,
    occupied,
    available: limit - occupied,
    tone,
    usedRatio,
    reservedRatio: Math.min(reserved / limit, 1 - usedRatio),
  }
}
