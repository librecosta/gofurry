import { useRef, type ComponentPropsWithRef, type ReactElement } from 'react'
import { IconButton } from '../actions/Actions'
import { FieldFrame, type FieldProps } from './FieldFrame'
import styles from './TextField.module.scss'

export type TextFieldProps = FieldProps &
  Omit<ComponentPropsWithRef<'input'>, 'size' | 'type' | 'children'> & {
    size?: 'sm' | 'md' | 'lg' | 'xl'
    variant?: 'filled' | 'outline'
    type?: 'text' | 'url' | 'email' | 'tel' | 'search'
    leading?: string | ReactElement
    trailing?: string | ReactElement
    action?: { label: string; icon: ReactElement; onClick: () => void; disabled?: boolean }
  }

export function TextField({
  id,
  label,
  hideLabel,
  description,
  error,
  keepDescription,
  className,
  'aria-describedby': describedBy,
  'aria-invalid': invalid,
  size = 'md',
  variant = 'filled',
  type = 'text',
  leading,
  trailing,
  action,
  disabled,
  readOnly,
  onBlur,
  onKeyDown,
  onCompositionStart,
  onCompositionEnd,
  ...input
}: TextFieldProps) {
  const composing = useRef(false)
  return (
    <FieldFrame
      id={id}
      label={label}
      hideLabel={hideLabel}
      className={className}
      description={description}
      error={error}
      keepDescription={keepDescription}
      aria-describedby={describedBy}
      aria-invalid={invalid}
      aria-label={input['aria-label']}
      aria-labelledby={input['aria-labelledby']}
    >
      {control => (
        <div className={styles.field} data-size={size} data-search={type === 'search' || undefined}>
          <div
            className={styles.control}
            data-variant={variant}
            data-disabled={disabled || undefined}
            data-readonly={readOnly || undefined}
            data-invalid={String(control['aria-invalid']) === 'true' || undefined}
            data-action={action ? '' : undefined}
            onClick={event => {
              if (event.target === event.currentTarget) event.currentTarget.querySelector('input')?.focus()
            }}
          >
            {leading && <span aria-hidden="true">{leading}</span>}
            <input
              {...input}
              {...control}
              type={type}
              readOnly={readOnly}
              disabled={disabled}
              onBlur={event => {
                composing.current = false
                onBlur?.(event)
              }}
              onCompositionStart={event => {
                composing.current = true
                onCompositionStart?.(event)
              }}
              onCompositionEnd={event => {
                composing.current = false
                onCompositionEnd?.(event)
              }}
              onKeyDown={event => {
                if (
                  event.key === 'Enter' &&
                  (composing.current || event.nativeEvent.isComposing || event.nativeEvent.keyCode === 229)
                ) {
                  event.preventDefault()
                  event.stopPropagation()
                  return
                }
                onKeyDown?.(event)
              }}
            />
            {trailing && <span aria-hidden="true">{trailing}</span>}
          </div>
          {action && (
            <IconButton
              type="button"
              size="xs"
              className={styles.action}
              aria-label={action.label}
              disabled={disabled || action.disabled}
              onClick={action.onClick}
            >
              {action.icon}
            </IconButton>
          )}
        </div>
      )}
    </FieldFrame>
  )
}
