import type { RadioGroup as BaseGroup } from '@base-ui/react/radio-group'
import { useState, useEffect, useId, useImperativeHandle, useLayoutEffect, useRef, type Ref } from 'react'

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

// Base UI owns activation and the native inputs, but doesn't reset its value
// when a plain HTML form resets. Follow the form owner after a non-cancelled reset.
export function useFormValue<T, E extends HTMLElement>(
  value: T | undefined,
  initial: T,
  form: string | undefined,
  ref: Ref<E> | undefined,
) {
  const root = useRef<E>(null)
  useImperativeHandle(ref, () => root.current!, [])
  const [local, setLocal] = useState(initial)
  const controlled = value !== undefined
  useEffect(() => {
    if (controlled) return
    const owner = form ? root.current?.ownerDocument.getElementById(form) : root.current?.closest('form')
    if (!owner) return
    let frame = 0
    const reset = (event: Event) => {
      cancelAnimationFrame(frame)
      frame = requestAnimationFrame(() => {
        if (!event.defaultPrevented) setLocal(initial)
      })
    }
    owner.addEventListener('reset', reset)
    return () => {
      cancelAnimationFrame(frame)
      owner.removeEventListener('reset', reset)
    }
  }, [form, initial, controlled])
  return { root, current: controlled ? value : local, update: controlled ? undefined : setLocal }
}

// Base UI keeps the last focused item as the tab stop, even after an external
// value change or reset. Only reconcile entry from outside the group.
function syncTabStop(group: HTMLElement) {
  const items = Array.from(group.querySelectorAll<HTMLElement>('[role="radio"]'))
  const enabled = items.filter(item => !item.hasAttribute('data-disabled'))
  const target = enabled.find(item => item.getAttribute('aria-checked') === 'true') ?? enabled[0]
  for (const item of items) {
    const index = item === target ? 0 : -1
    if (item.tabIndex !== index) item.tabIndex = index
  }
}

export function useRadioGroup<Value extends string>(props: BaseGroup.Props<Value>) {
  const { value, defaultValue, onValueChange, ref, ...rest } = props
  const groupId = useId()
  const state = useFormValue(value, defaultValue ?? null, props.form, ref)
  useLayoutEffect(() => {
    const group = state.root.current!
    if (!group.contains(group.ownerDocument.activeElement)) syncTabStop(group)
    // Native reset must preserve a controlled selection even when Base UI
    // reuses the same radio children and skips rendering their inputs.
    if (value !== undefined) {
      for (const input of group.querySelectorAll<HTMLInputElement>('input[type="radio"]')) {
        if (input.defaultChecked !== input.checked) input.defaultChecked = input.checked
      }
    }
  })

  return {
    ...rest,
    ref: state.root,
    name: props.name ?? (props.required ? groupId : undefined),
    value: state.current,
    onBlur(event) {
      props.onBlur?.(event)
      if (!event.currentTarget.contains(event.relatedTarget)) syncTabStop(event.currentTarget)
    },
    onValueChange(next, event) {
      if (next === null) return
      onValueChange?.(next, event)
      if (!event.isCanceled) state.update?.(next)
    },
  } satisfies BaseGroup.Props<Value | null>
}
