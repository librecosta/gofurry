import { Checkbox as BaseCheckbox } from '@base-ui/react/checkbox'
import { Radio as BaseRadio } from '@base-ui/react/radio'
import { RadioGroup as BaseGroup } from '@base-ui/react/radio-group'
import { Switch as BaseSwitch } from '@base-ui/react/switch'
import { CheckIcon } from '@phosphor-icons/react/dist/csr/Check'
import { MinusIcon } from '@phosphor-icons/react/dist/csr/Minus'
import { useLayoutEffect, useId } from 'react'
import { useChoiceInput, useFormValue, useRadioGroup } from './useChoiceInput'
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

export type SwitchProps = Choice<BaseSwitch.Root.Props>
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

function ChoiceContent({
  caption,
  radioSize,
  mixed,
}: {
  caption: ReturnType<typeof useCaption>
  radioSize?: RadioProps['size']
  mixed?: boolean
}) {
  // Paint both circles in one coordinate system so they snap together.
  const center = radioSize === 'sm' ? 7 : 8
  const Mark = mixed ? MinusIcon : CheckIcon
  return (
    <>
      <span className={styles.box} aria-hidden="true">
        {radioSize ? (
          <svg viewBox={`0 0 ${center * 2} ${center * 2}`}>
            <circle
              cx={center}
              cy={center}
              r={center - 1}
              stroke="currentColor"
              strokeWidth={2}
              fill="none"
            />
            <circle cx={center} cy={center} r={3} fill="currentColor" />
          </svg>
        ) : (
          <Mark weight="bold" />
        )}
      </span>
      <ChoiceText caption={caption} />
    </>
  )
}

function ChoiceText({ caption }: { caption: ReturnType<typeof useCaption> }) {
  return (
    (caption.title || caption.hint || caption.error) && (
      <span className={styles.copy}>
        {caption.title}
        {caption.hint}
        {caption.error}
      </span>
    )
  )
}

function useToggle(props: CheckboxProps | SwitchProps) {
  const { checked, defaultChecked = false, ref, onCheckedChange } = props
  const input = useChoiceInput(props.inputRef)
  const state = useFormValue(checked, defaultChecked, props.form, ref)
  useLayoutEffect(() => {
    if (checked !== undefined && input.current) input.current.defaultChecked = checked
  }, [checked, input])
  return {
    ref: state.root,
    inputRef: input,
    checked: state.current,
    onCheckedChange(next: boolean, event: BaseSwitch.Root.ChangeEventDetails) {
      onCheckedChange?.(next, event)
      if (!event.isCanceled) state.update?.(next)
    },
  }
}

export function Switch(props: SwitchProps) {
  const caption = useCaption(props)
  const toggle = useToggle(props)
  const { label, description, size = 'md', className, defaultChecked, ...rest } = props
  return (
    <BaseSwitch.Root
      {...rest}
      {...caption.aria}
      {...toggle}
      className={[styles.choice, className].filter(Boolean).join(' ')}
      data-size={size}
    >
      <span className={styles.track} aria-hidden="true">
        <BaseSwitch.Thumb className={styles.thumb} />
      </span>
      <ChoiceText caption={caption} />
    </BaseSwitch.Root>
  )
}

export function Checkbox(props: CheckboxProps) {
  const caption = useCaption(props)
  const toggle = useToggle(props)
  const { label, description, error, size = 'md', className, defaultChecked, ...rest } = props
  return (
    <BaseCheckbox.Root
      {...rest}
      {...caption.aria}
      {...toggle}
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
      <ChoiceContent caption={caption} radioSize={size} />
    </BaseRadio.Root>
  )
}

export function RadioGroup<Value extends string>(props: RadioGroupProps<Value>) {
  const caption = useCaption(props)
  const { label, description, error, className, children, ...rest } = props
  const group = useRadioGroup(rest)
  return (
    <BaseGroup<Value | null>
      {...group}
      {...caption.aria}
      className={[styles.group, className].filter(Boolean).join(' ')}
    >
      {caption.title && <div className={styles.legend}>{caption.title}</div>}
      {caption.hint}
      {children}
      {caption.error}
    </BaseGroup>
  )
}
