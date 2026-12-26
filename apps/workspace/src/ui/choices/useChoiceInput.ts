import { useImperativeHandle, useLayoutEffect, useRef, type Ref } from 'react'

// Like Main and Start, only bridge Base UI's synthetic clicks on Chromium
// versions that dispatch PointerEvent without native checkbox activation.
let needsMouseClick: boolean | undefined

export function useChoiceInput(ref: Ref<HTMLInputElement> | undefined) {
  const input = useRef<HTMLInputElement>(null)
  useImperativeHandle(ref, () => input.current!, [])
  useLayoutEffect(() => {
    const node = input.current
    if (!node || typeof PointerEvent === 'undefined') return
    if (needsMouseClick === undefined) {
      const probe = document.createElement('input')
      probe.type = 'checkbox'
      probe.dispatchEvent(new PointerEvent('click', { bubbles: true, cancelable: true }))
      needsMouseClick = !probe.checked
    }
    if (!needsMouseClick) return
    const activate = (event: MouseEvent) => {
      if (event.isTrusted || !(event instanceof PointerEvent) || event.defaultPrevented) return
      event.stopPropagation()
      node.dispatchEvent(new MouseEvent('click', event))
    }
    node.addEventListener('click', activate)
    return () => node.removeEventListener('click', activate)
  }, [])
  return input
}
