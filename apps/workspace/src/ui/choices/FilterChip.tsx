import { Button as BaseButton } from '@base-ui/react/button'
import { CheckIcon } from '@phosphor-icons/react/dist/csr/Check'
import { XIcon } from '@phosphor-icons/react/dist/csr/X'
import type { ReactElement, Ref } from 'react'
import styles from './FilterChip.module.scss'

export type FilterChipProps = {
  label: string
  size?: 'sm' | 'md'
  icon?: ReactElement
  className?: string
  disabled?: boolean
  ref?: Ref<HTMLButtonElement>
} & (
  | { selected: boolean; onSelect: () => void; onRemove?: never; removeLabel?: never }
  | { onRemove: () => void; removeLabel: string; selected?: never; onSelect?: never }
)

export function FilterChip(props: FilterChipProps) {
  const { label, size = 'md', disabled, icon, className, ref } = props
  if (!label.trim()) throw new Error('A filter requires a label')
  const leading = props.selected ? <CheckIcon /> : icon
  const content = (
    <>
      {leading && (
        <span className={styles.icon} aria-hidden="true">
          {leading}
        </span>
      )}
      <span className={styles.text}>{label}</span>
    </>
  )
  const classes = [styles.chip, className].filter(Boolean).join(' ')
  if (props.onRemove) {
    if (!props.removeLabel.trim()) throw new Error('A removable filter requires a removal label')
    return (
      <span
        className={classes}
        data-size={size}
        data-disabled={disabled || undefined}
        data-removable=""
        title={label}
      >
        {content}
        <BaseButton
          type="button"
          className={styles.remove}
          ref={ref}
          aria-label={props.removeLabel}
          onClick={props.onRemove}
          disabled={disabled}
        >
          <XIcon aria-hidden="true" />
        </BaseButton>
      </span>
    )
  }
  return (
    <BaseButton
      type="button"
      className={classes}
      data-size={size}
      ref={ref}
      aria-pressed={props.selected}
      onClick={props.onSelect}
      disabled={disabled}
    >
      {content}
    </BaseButton>
  )
}
