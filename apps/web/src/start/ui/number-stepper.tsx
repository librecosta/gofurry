import { NumberField } from '@base-ui/react/number-field'
import { MinusIcon } from '@phosphor-icons/react/dist/ssr/Minus'
import { PlusIcon } from '@phosphor-icons/react/dist/ssr/Plus'
import { cx } from '../../styles/classes'
import controls from './controls.module.scss'
import styles from './number-stepper.module.scss'

export function StartNumberStepper({ label, decrease, increase, value, min, max, step = 1, disabled, onChange }: {
  label: string; decrease: string; increase: string; value: number | null; min: number; max: number
  step?: number; disabled?: boolean; onChange: (value: number | null) => void
}) {
  return <NumberField.Root value={value} min={min} max={max} step={step} disabled={disabled} onValueChange={onChange}>
    <NumberField.Group aria-label={label} className={styles.group}>
      <NumberField.Decrement aria-label={decrease} className={cx(controls.glass, styles.action)}><MinusIcon size={14} /></NumberField.Decrement>
      <NumberField.Input aria-label={label} className={cx(controls.acrylic, styles.input)} />
      <NumberField.Increment aria-label={increase} className={cx(controls.glass, styles.action)}><PlusIcon size={14} /></NumberField.Increment>
    </NumberField.Group>
  </NumberField.Root>
}
