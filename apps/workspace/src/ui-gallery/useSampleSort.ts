import { useState } from 'react'
import type { SortDirection } from '../ui/display/Table'

type Field = 'name' | 'byteSize' | 'date' | 'actor' | 'time' | 'target' | 'count' | 'type'
export function useSampleSort(zh: boolean, initial: Field) {
  const [order, setOrder] = useState<{ field: Field; direction: SortDirection }>({
    field: initial,
    direction: 'desc',
  })
  const locale = zh ? 'zh' : 'en'
  const collator = new Intl.Collator(locale, { numeric: true })
  return {
    field: order.field,
    reset: () => setOrder({ field: initial, direction: 'desc' }),
    header(field: Field, defaultDirection: SortDirection = 'asc') {
      return {
        locale,
        defaultDirection,
        direction: order.field === field ? order.direction : undefined,
        onSort: (direction: SortDirection) => setOrder({ field, direction }),
      } as const
    },
    compare(a: string | number | null, b: string | number | null) {
      // Missing values stay last in either direction. Ties retain fixture order.
      if (a == null || b == null) return Number(a == null) - Number(b == null)
      const result =
        typeof a === 'number' && typeof b === 'number' ? a - b : collator.compare(String(a), String(b))
      return order.direction === 'asc' ? result : -result
    },
  }
}
export type SampleSort = ReturnType<typeof useSampleSort>
