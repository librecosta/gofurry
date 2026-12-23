import { createContext, useEffect } from 'react'

export const DesktopMenuOpen = createContext(false)
export const dragSelector = '[data-quick-drag], [data-dragging]'
const activeOverlay = '[role="dialog"]:not([data-closed]), [role="menu"]:not([data-closed]), dialog[open]'
const editing = 'input, textarea, select, [role="textbox"], [role="combobox"], [role="slider"], [role="spinbutton"], [role="listbox"], [role="radio"], [role="switch"]'

export function canWake(event: Event) {
  const target = event.target
  if (event.defaultPrevented || !(target instanceof HTMLElement)) return false
  // An exiting portal can still own focus until Motion completes its exit.
  const leaving = target.closest('[data-closed]')
  const background = target === document.body || target === document.documentElement
  if (!leaving) {
    if (target.isContentEditable || target.closest(editing)) return false
    if (!background && !target.closest('[data-start-page]')) return false
  }
  if (event instanceof KeyboardEvent) {
    if (event.metaKey || (event.ctrlKey || event.altKey) && !event.getModifierState('AltGraph')) return false
    if (event.key === ' ' && !background && !leaving) return false
    if (!isText(event)) return false
  }
  return !document.querySelector(activeOverlay + ', [data-clean-view], ' + dragSelector)
}

function isText(event: KeyboardEvent) {
  return event.key === 'Dead' || event.keyCode === 229 || [...event.key].length === 1
}

// A closing popup may finish after the user has already started searching.
export function restoreFocus(target: HTMLElement | boolean | null = true) {
  return document.activeElement?.closest('[data-start-search], [data-desktop-menu], [data-clean-view]') ? false : target
}

export function useDesktopInput() {
  useEffect(() => {
    const root = document.documentElement
    const set = (mode: string) => {
      if (root.dataset.startInput !== mode) root.dataset.startInput = mode
    }
    const pointer = () => set('pointer')
    function key(event: KeyboardEvent) {
      if (event.key === 'Tab') set('tab')
      else if (event.key.startsWith('Arrow') || ['Home', 'End', 'Enter', ' ', 'ContextMenu', 'F10'].includes(event.key)) set('keyboard')
      else if (isText(event)) set('text')
    }
    document.addEventListener('pointerdown', pointer, true)
    document.addEventListener('keydown', key, true)
    return () => {
      document.removeEventListener('pointerdown', pointer, true)
      document.removeEventListener('keydown', key, true)
      delete root.dataset.startInput
    }
  }, [])
}
