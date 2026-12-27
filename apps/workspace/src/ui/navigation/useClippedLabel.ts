import { useLayoutEffect, useRef, useState } from 'react'

export function useClippedLabel(label: string, inactive = false) {
  const caption = useRef<HTMLSpanElement>(null)
  const [clipped, setClipped] = useState(false)
  useLayoutEffect(() => {
    const node = caption.current
    if (!node || inactive) return
    const measure = () => setClipped(node.scrollWidth > node.clientWidth)
    measure()
    const observer = new ResizeObserver(measure)
    observer.observe(node)
    return () => observer.disconnect()
  }, [label, inactive])
  return [caption, !inactive && clipped] as const
}
