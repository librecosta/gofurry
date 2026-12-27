// Rows use display dimensions. Very long panoramas get a bounded slot with contain.
export function justify(
  images: readonly { width: number; height: number }[],
  width: number,
  target: number,
  gap: number,
) {
  const floor = Math.max(0.4, 44 / Math.max(44, target))
  const ratios = images.map(i => Math.min(4, Math.max(floor, i.width / i.height)))
  const slots: { width: number; height: number }[] = []
  let start = 0,
    sum = 0,
    narrow = Infinity
  function flush(end: number, last: boolean) {
    const room = width - (end - start - 1) * gap
    const height = Math.min(room / sum, last ? target : target * 1.4)
    let x = 0
    for (let i = start; i < end; i++) {
      const across = Math.round(x + ratios[i] * height) - Math.round(x)
      slots.push({ width: across, height: Math.round(height) })
      x += ratios[i] * height
    }
    start = end
    sum = 0
    narrow = Infinity
  }
  for (let i = 0; i < ratios.length; i++) {
    const next = sum + ratios[i]
    const room = width - (i - start) * gap
    // Break before an outlier would squeeze a neighbour below its touch target.
    if (
      i > start &&
      ((room / next) * Math.min(narrow, ratios[i]) < 44 ||
        (room / next < target * 0.78 && (room + gap) / sum <= target * 1.4))
    )
      flush(i, false)
    narrow = Math.min(narrow, ratios[i])
    sum += ratios[i]
    if (sum * target >= width - (i - start) * gap) flush(i + 1, false)
  }
  if (start < images.length) flush(images.length, true)
  return slots
}
