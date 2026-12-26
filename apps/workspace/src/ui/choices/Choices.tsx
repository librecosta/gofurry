import { Checkbox as BaseCheckbox } from '@base-ui/react/checkbox'
import { Radio as BaseRadio } from '@base-ui/react/radio'
import { RadioGroup as BaseGroup } from '@base-ui/react/radio-group'
import { CheckIcon } from '@phosphor-icons/react/dist/csr/Check'
import { MinusIcon } from '@phosphor-icons/react/dist/csr/Minus'
import { useEffect, useLayoutEffect, useId, useImperativeHandle, useRef, useState, type Ref } from 'react'
import { useChoiceInput } from './useChoiceInput'
import styles from './Choices.module.scss'

type Caption = {
  label?: string
  'aria-label'?: string
  'aria-labelledby'?: string
  'aria-describedby'?: string
  description?: string
  className?: string
} & ({ label: string } | { 'aria-label': string } | { 'aria-labelledby': string })

type Choice<T> = Omit<
  T,
  'render' | 'children' | 'className' | 'nativeButton' | 'parent' | 'aria-checked' | 'role'
> &
  Caption & {
    size?: 'sm' | 'md'
  }

export type CheckboxProps = Choice<BaseCheckbox.Root.Props> & { error?: string }
export type RadioProps = Choice<BaseRadio.Root.Props<string>>
export type RadioGroupProps<Value extends string = string> = Omit<
  BaseGroup.Props<Value>,
  'render' | 'className' | 'role'
> &
  Caption & {
    error?: string
  }

function useCaption(
  props: Caption & { error?: string; 'aria-invalid'?: BaseCheckbox.Root.Props['aria-invalid'] },
) {
  const id = useId()
  const { label, description, error, 'aria-label': name, 'aria-labelledby': by } = props
  if (!label?.trim() && !name?.trim() && !by?.trim())
    throw new Error('A choice requires a label or accessible name')
  const described = [props['aria-describedby'], description && id + '-hint', error && id + '-error'].filter(
    Boolean,
  )
  return {
    aria: {
      'aria-labelledby': by || (label && !name ? id : undefined),
      'aria-describedby': described.join(' ') || undefined,
      'aria-invalid': error ? true : props['aria-invalid'],
    },
    title: label && <span id={id}>{label}</span>,
    hint: description && (
      <span id={id + '-hint'} className={styles.hint}>
        {description}
      </span>
    ),
    error: error && (
      <span id={id + '-error'} className={styles.error}>
        {error}
      </span>
    ),
  }
}

// Base UI owns activation and the native inputs, but doesn't reset its value
// when a plain HTML form resets. Follow the form owner after a non-cancelled reset.
function useFormValue<T, E extends HTMLElement>(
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

function ChoiceContent({
  caption,
  radio,
  mixed,
}: {
  caption: ReturnType<typeof useCaption>
  radio?: boolean
  mixed?: boolean
}) {
  const Mark = mixed ? MinusIcon : CheckIcon
  return (
    <>
      <span className={styles.box} aria-hidden="true">
        {radio ? <span className={styles.dot} /> : <Mark weight="bold" />}
      </span>
      {(caption.title || caption.hint || caption.error) && (
        <span className={styles.copy}>
          {caption.title}
          {caption.hint}
          {caption.error}
        </span>
      )}
    </>
  )
}

export function Checkbox(props: CheckboxProps) {
  const caption = useCaption(props)
  const {
    label,
    description,
    error,
    size = 'md',
    className,
    checked,
    defaultChecked = false,
    onCheckedChange,
    ref,
    ...rest
  } = props
  const input = useChoiceInput(props.inputRef)
  const state = useFormValue(checked, defaultChecked, props.form, ref)
  useLayoutEffect(() => {
    if (checked !== undefined && input.current) input.current.defaultChecked = checked
  }, [checked, input])
  return (
    <BaseCheckbox.Root
      {...rest}
      {...caption.aria}
      ref={state.root}
      inputRef={input}
      checked={state.current}
      onCheckedChange={(next, event) => {
        onCheckedChange?.(next, event)
        if (!event.isCanceled) state.update?.(next)
      }}
      className={[styles.choice, className].filter(Boolean).join(' ')}
      data-size={size}
    >
      <ChoiceContent caption={caption} mixed={props.indeterminate} />
    </BaseCheckbox.Root>
  )
}

export function Radio(props: RadioProps) {
  const caption = useCaption(props)
  const input = useChoiceInput(props.inputRef)
  const { label, description, size = 'md', className, ...rest } = props
  return (
    <BaseRadio.Root
      {...rest}
      {...caption.aria}
      inputRef={input}
      render={(attributes, state) => (
        <span {...attributes} tabIndex={state.disabled ? -1 : attributes.tabIndex} />
      )}
      className={[styles.choice, className].filter(Boolean).join(' ')}
      data-size={size}
    >
      <ChoiceContent caption={caption} radio />
    </BaseRadio.Root>
  )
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

export function RadioGroup<Value extends string>(props: RadioGroupProps<Value>) {
  const caption = useCaption(props)
  const { label, description, error, className, children, value, defaultValue, onValueChange, ref, ...rest } =
    props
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
  return (
    <BaseGroup<Value | null>
      {...rest}
      {...caption.aria}
      ref={state.root}
      name={props.name ?? (props.required ? groupId : undefined)}
      value={state.current}
      onBlur={event => {
        props.onBlur?.(event)
        if (!event.currentTarget.contains(event.relatedTarget)) syncTabStop(event.currentTarget)
      }}
      onValueChange={(next, event) => {
        if (next === null) return
        onValueChange?.(next, event)
        if (!event.isCanceled) state.update?.(next)
      }}
      className={[styles.group, className].filter(Boolean).join(' ')}
    >
      {caption.title && <div className={styles.legend}>{caption.title}</div>}
      {caption.hint}
      {children}
      {caption.error}
    </BaseGroup>
  )
}
