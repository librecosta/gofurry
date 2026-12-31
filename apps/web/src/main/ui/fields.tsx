import { useId, useRef, useState, type ComponentPropsWithRef, type KeyboardEvent, type ReactNode, type RefObject } from 'react'
import { MagnifyingGlassIcon } from '@phosphor-icons/react/dist/ssr/MagnifyingGlass'
import { XIcon } from '@phosphor-icons/react/dist/ssr/X'
import { cx } from '../../styles/classes'
import styles from './fields.module.scss'

export type FieldProps = {
  id?: string
  label: string
  description?: string
  error?: string
  size?: 'compact' | 'default' | 'large'
}

export function isImeKey(event: KeyboardEvent<HTMLInputElement>, composing: boolean) {
  return composing || event.nativeEvent.isComposing || event.nativeEvent.keyCode === 229
}

export function useFieldControl({ id, description, error, 'aria-describedby': describedBy }: Omit<FieldProps, 'label'> & {
  'aria-describedby'?: string
}) {
  const generatedId = useId()
  const controlId = id ?? generatedId
  return {
    id: controlId,
    'aria-describedby': [describedBy, description && controlId + '-hint', error && controlId + '-error'].filter(Boolean).join(' ') || undefined,
    'aria-invalid': error ? true : undefined,
  } as const
}

export function FieldFrame({ id, label, description, error, children, hideLabel }: FieldProps & { id: string; children: ReactNode; hideLabel?: boolean }) {
  return <div className={styles.field}>
    <label className={hideLabel ? styles.hiddenLabel : styles.label} id={id + '-label'} htmlFor={id}>{label}</label>
    {children}
    {description && <span className={styles.hint} id={id + '-hint'}>{description}</span>}
    {error && <span className={styles.error} id={id + '-error'}>{error}</span>}
  </div>
}

type TextFieldProps = FieldProps & Omit<ComponentPropsWithRef<'input'>, 'size'> & { hideLabel?: boolean }
export function TextField({ id, label, description, error, size, className, type = 'text', hideLabel, ...props }: TextFieldProps) {
  const control = useFieldControl({ id, description, error, 'aria-describedby': props['aria-describedby'] })
  return <FieldFrame id={control.id} label={label} description={description} error={error} hideLabel={hideLabel}>
    <input {...props} {...control} aria-invalid={control['aria-invalid'] ?? props['aria-invalid']}
      className={cx(styles.control, className)} type={type} data-size={size} />
  </FieldFrame>
}

export function Textarea({ id, label, description, error, size, className, hideLabel, rows = 4, ...props }:
  FieldProps & { hideLabel?: boolean } & ComponentPropsWithRef<'textarea'>) {
  const control = useFieldControl({ id, description, error, 'aria-describedby': props['aria-describedby'] })
  return <FieldFrame id={control.id} label={label} description={description} error={error} hideLabel={hideLabel}>
    <textarea {...props} {...control} aria-invalid={control['aria-invalid'] ?? props['aria-invalid']}
      className={cx(styles.control, styles.textarea, className)} data-size={size} rows={rows} />
  </FieldFrame>
}

type SearchFieldProps = Omit<TextFieldProps, 'type' | 'value' | 'defaultValue' | 'onChange' | 'ref'> & {
  value: string
  onValueChange: (value: string) => void
  clearLabel?: string
  inputRef?: RefObject<HTMLInputElement | null>
}

export function SearchField({
  id, label, description, error, size, value, onValueChange, clearLabel = 'Clear search', className,
  onCompositionStart, onCompositionEnd, onKeyDown, hideLabel, inputRef, ...props
}: SearchFieldProps) {
  const control = useFieldControl({ id, description, error, 'aria-describedby': props['aria-describedby'] })
  const localInput = useRef<HTMLInputElement>(null)
  const input = inputRef ?? localInput
  const composing = useRef(false)
  const [draft, setDraft] = useState<string | null>(null)
  const displayed = draft ?? value
  const invalid = control['aria-invalid'] ?? props['aria-invalid']

  return <FieldFrame id={control.id} label={label} description={description} error={error} hideLabel={hideLabel}>
    <div className={cx(styles.control, styles.group, className)} data-size={size}
      data-disabled={props.disabled ? '' : undefined} data-invalid={invalid === true || invalid === 'true' ? '' : undefined}>
      <MagnifyingGlassIcon className={styles.groupIcon} size={18} aria-hidden="true" />
      <input {...props} {...control} ref={input} className={styles.input} type="search" value={displayed} aria-invalid={invalid}
        onChange={event => {
          const next = event.currentTarget.value
          if (composing.current) setDraft(next)
          else if (next !== value) onValueChange(next)
        }}
        onCompositionStart={event => {
          composing.current = true
          setDraft(event.currentTarget.value)
          onCompositionStart?.(event)
        }}
        onCompositionEnd={event => {
          composing.current = false
          setDraft(null)
          if (event.currentTarget.value !== value) onValueChange(event.currentTarget.value)
          onCompositionEnd?.(event)
        }}
        onKeyDown={event => {
          if (isImeKey(event, composing.current)) {
            if (event.key === 'Enter') event.preventDefault()
            return
          }
          onKeyDown?.(event)
        }} />
      {displayed && !props.disabled && !props.readOnly && <button className={styles.fieldAction} type="button"
        aria-label={clearLabel} onClick={() => { onValueChange(''); input.current?.focus() }}>
        <XIcon size={14} aria-hidden="true" />
      </button>}
    </div>
  </FieldFrame>
}
