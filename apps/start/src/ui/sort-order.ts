export type SortDirection = -1 | 1

export function moveSortableItem<T>(order: T[], item: T, offset: SortDirection): T[] {
  const index = order.indexOf(item)
  const target = index + offset
  if (index < 0 || target < 0 || target >= order.length) return order
  const next = [...order]
  next[index] = order[target]
  next[target] = item
  return next
}
