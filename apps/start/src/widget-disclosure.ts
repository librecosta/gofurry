import { useEffect, useLayoutEffect, useRef, useState, type FocusEvent, type PointerEvent as ReactPointerEvent } from 'react'

export function useWidgetDisclosure(smart: boolean, floating: boolean, active: boolean) {
  const root = useRef<HTMLDivElement>(null)
  const toggle = useRef<HTMLButtonElement>(null)
  const [expanded, setExpanded] = useState(!smart && !floating)
  const [inside, setInside] = useState(false)
  const [focused, setFocused] = useState(false)
  const restoring = useRef(false)

  // Only a real departure starts the delay. Re-entry cancels the single timer,
  // and CSS reverses the current plate transition from its interpolated size.
  useEffect(() => {
    if (!smart || !expanded || inside || focused || active) return
    const timer = window.setTimeout(() => setExpanded(false), 550)
    return () => window.clearTimeout(timer)
  }, [smart, expanded, inside, focused, active])

  useLayoutEffect(() => {
    if (smart && expanded && document.activeElement === toggle.current) {
      root.current?.querySelector<HTMLElement>('[data-widget-trigger]')?.focus({ preventScroll: true })
    }
  }, [smart, expanded])

  useEffect(() => {
    if ((!smart && !floating) || !expanded || active) return
    const outside = (event: PointerEvent) => {
      if (!root.current?.contains(event.target as Node)) setExpanded(false)
    }
    const escape = (event: KeyboardEvent) => {
      if (event.key !== 'Escape' || event.defaultPrevented) return
      event.preventDefault()
      setExpanded(false)
      restoring.current = true
      toggle.current?.focus({ preventScroll: true })
      restoring.current = false
    }
    const visibility = () => {
      if (!document.hidden) return
      setInside(false)
      if (!focused) setExpanded(false)
    }
    document.addEventListener('pointerdown', outside, true)
    document.addEventListener('keydown', escape, true)
    document.addEventListener('visibilitychange', visibility)
    return () => {
      document.removeEventListener('pointerdown', outside, true)
      document.removeEventListener('keydown', escape, true)
      document.removeEventListener('visibilitychange', visibility)
    }
  }, [smart, floating, expanded, active, focused])

  const interaction = smart ? {
    onPointerEnter(event: ReactPointerEvent) {
      setInside(true)
      if (event.pointerType === 'mouse') setExpanded(true)
    },
    onPointerLeave(event: ReactPointerEvent) {
      if (event.pointerType !== 'touch') setInside(false)
    },
    onFocusCapture(event: FocusEvent) {
      if (restoring.current || !event.target.matches(':focus-visible')) return
      setFocused(true)
      setExpanded(true)
    },
    onBlurCapture() { setFocused(false) },
  } : undefined

  return { root, toggle, expanded, setExpanded, interaction }
}
