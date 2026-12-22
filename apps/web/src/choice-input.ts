// Base UI forwards clicks to its hidden inputs as PointerEvents. Older
// Chromium dispatches the event but only performs activation for MouseEvents.
let needsMouseClick: boolean | undefined

export function choiceInput(input: HTMLInputElement | null) {
  if (!input || typeof PointerEvent === 'undefined') return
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
    input.dispatchEvent(new MouseEvent('click', event))
  }
  input.addEventListener('click', activate)
  return () => input.removeEventListener('click', activate)
}
