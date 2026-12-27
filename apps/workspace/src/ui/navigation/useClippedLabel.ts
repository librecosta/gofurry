import { useLayoutEffect, useRef, useState } from 'react'

// Lists and trees can contain many independent labels in a single scrollport.
const measurements = new Map<Element, () => void>()
let observer: ResizeObserver | undefined

export function useClippedLabel(label: string, inactive = false) {
  const caption = useRef<HTMLSpanElement>(null)
  const [clipped, setClipped] = useState(false)
  useLayoutEffect(() => {
    const node = caption.current
    if (!node || inactive) return
    const measure = () => setClipped(node.scrollWidth > node.clientWidth)
    measure()
    observer ??= new ResizeObserver(entries => {
      for (const entry of entries) measurements.get(entry.target)?.()
    })
    measurements.set(node, measure)
    observer.observe(node)
    return () => {
      observer?.unobserve(node)
      measurements.delete(node)
      if (!measurements.size) {
        observer?.disconnect()
        observer = undefined
      }
    }
  }, [label, inactive])
  return [caption, !inactive && clipped] as const
}
