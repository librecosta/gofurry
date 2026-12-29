import { useId, type AriaAttributes, type ReactNode } from 'react'
import styles from './TextField.module.scss'

export type FieldProps = {
  'aria-label'?: string
  'aria-labelledby'?: string
  id?: string
  label?: string
  hideLabel?: boolean
  description?: string
  error?: string
  keepDescription?: boolean
  className?: string
  'aria-describedby'?: string
  'aria-invalid'?: AriaAttributes['aria-invalid']
}

type Control = Pick<FieldProps, 'aria-label' | 'aria-labelledby' | 'aria-describedby' | 'aria-invalid'> & {
  id: string
}

export type FieldFrameProps = FieldProps & {
  required?: boolean
  counter?: ReactNode
  counterAtLabel?: boolean
  children: (control: Control) => ReactNode
}

export function FieldFrame({
  id,
  label,
  hideLabel,
  description,
  error,
  keepDescription,
  className,
  children,
  counter,
  counterAtLabel,
  required,
  'aria-label': ariaLabel,
  'aria-labelledby': labelledBy,
  'aria-describedby': external,
  'aria-invalid': invalid,
}: FieldFrameProps) {
  const generated = useId()
  if (!label?.trim() && !ariaLabel?.trim() && !labelledBy?.trim()) {
    throw new Error('FieldFrame requires a label or an accessible name')
  }
  const controlId = id || generated
  const hint = description && (!error || keepDescription)
  const ids = new Set(external?.split(/\s+/).filter(Boolean))
  if (counter) ids.add(controlId + '-count')
  if (hint) ids.add(controlId + '-hint')
  if (error) ids.add(controlId + '-error')
  const heading = label && (
    <label htmlFor={controlId} className={hideLabel ? styles.hidden : styles.label}>
      {label}
      {required && (
        <span className={styles.error} aria-hidden="true">
          {' *'}
        </span>
      )}
    </label>
  )
  const count = counter && <span id={controlId + '-count'}>{counter}</span>
  return (
    <div className={[styles.frame, className].filter(Boolean).join(' ')}>
      {counterAtLabel && counter ? (
        <div className={styles.messages}>
          {heading}
          {count}
        </div>
      ) : (
        heading
      )}
      {children({
        id: controlId,
        'aria-label': ariaLabel,
        'aria-labelledby': labelledBy,
        'aria-describedby': [...ids].join(' ') || undefined,
        'aria-invalid': error ? true : invalid,
      })}
      {(hint || error || (!counterAtLabel && counter)) && (
        <div className={styles.messages}>
          <div>
            {hint && (
              <span className={styles.hint} id={controlId + '-hint'}>
                {description}
              </span>
            )}
            {error && (
              <span className={styles.error} id={controlId + '-error'}>
                {error}
              </span>
            )}
          </div>
          {!counterAtLabel && count}
        </div>
      )}
    </div>
  )
}
