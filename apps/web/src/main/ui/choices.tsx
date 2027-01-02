import { PlusIcon } from '@phosphor-icons/react/dist/ssr/Plus'
import { choiceInput } from '../../choice-input'
import { useId, type ReactNode } from 'react'
import { Button as BaseButton } from '@base-ui/react/button'
import { Checkbox as BaseCheckbox } from '@base-ui/react/checkbox'
import { Radio as BaseRadio } from '@base-ui/react/radio'
import { RadioGroup } from '@base-ui/react/radio-group'
import { Slider as BaseSlider } from '@base-ui/react/slider'
import { Switch as BaseSwitch } from '@base-ui/react/switch'
import { CheckIcon } from '@phosphor-icons/react/dist/ssr/Check'
import { MinusIcon } from '@phosphor-icons/react/dist/ssr/Minus'
import { XIcon } from '@phosphor-icons/react/dist/ssr/X'
import { LayoutGroup, motion } from 'motion/react'
import { useMotionTiming } from '../../motion'
import styles from './choices.module.scss'

export { RadioGroup }

export function Checkbox({ label, ...props }: Omit<BaseCheckbox.Root.Props, 'className' | 'children' | 'render'> & { label: ReactNode }) {
  return <label className={styles.choice}>
    <BaseCheckbox.Root inputRef={choiceInput} {...props} className={styles.checkbox}>
      <BaseCheckbox.Indicator className={styles.checkmark}>
        <CheckIcon size={13} weight="bold" aria-hidden="true" />
        <MinusIcon size={13} weight="bold" aria-hidden="true" />
      </BaseCheckbox.Indicator>
    </BaseCheckbox.Root>
    <span>{label}</span>
  </label>
}

export function Radio<Value extends string>({ label, ...props }: Omit<BaseRadio.Root.Props<Value>, 'className' | 'children' | 'render'> & { label: ReactNode }) {
  return <label className={styles.choice}>
    <BaseRadio.Root inputRef={choiceInput} {...props} className={styles.radio}>
      <BaseRadio.Indicator className={styles.dot} />
    </BaseRadio.Root>
    <span>{label}</span>
  </label>
}

export function Switch({ label, compact, ...props }: Omit<BaseSwitch.Root.Props, 'className' | 'children' | 'render'> & { label: ReactNode; compact?: boolean }) {
  return <label className={styles.switchRow} data-compact={compact || undefined}>
    <span>{label}</span>
    <BaseSwitch.Root inputRef={choiceInput} {...props} className={styles.switch}>
      <BaseSwitch.Thumb className={styles.switchThumb} />
    </BaseSwitch.Root>
  </label>
}

type SliderProps = Omit<BaseSlider.Root.Props<number>, 'className' | 'children' | 'render' | 'orientation' | 'thumbAlignment'> & {
  label: string
  showValue?: boolean
}

export function Slider({ label, showValue = true, ...props }: SliderProps) {
  return <BaseSlider.Root<number> {...props} className={styles.slider}>
    <div className={styles.sliderCaption}>
      <BaseSlider.Label>{label}</BaseSlider.Label>
      {showValue && <BaseSlider.Value className={styles.sliderValue} aria-hidden="true" />}
    </div>
    <BaseSlider.Control className={styles.sliderControl}>
      <BaseSlider.Track className={styles.sliderTrack}>
        <BaseSlider.Indicator className={styles.sliderFill} />
        <BaseSlider.Thumb className={styles.sliderThumb} />
      </BaseSlider.Track>
    </BaseSlider.Control>
  </BaseSlider.Root>
}

export function SegmentedControl<Value extends string>({ label, choices, value, onChange, onReselect, size = 'compact', disabled }: {
  label: string
  choices: readonly { value: Value; label: ReactNode; disabled?: boolean }[]
  value: Value
  onChange: (value: Value) => void
  onReselect?: (value: Value) => void
  size?: 'compact' | 'default'
  disabled?: boolean
}) {
  const id = useId()
  const transition = useMotionTiming(0.22, [0.2, 0, 0.3, 1])
  return <LayoutGroup id={id}>
    <RadioGroup<Value> aria-label={label} value={value} onValueChange={onChange} disabled={disabled}
      data-size={size} className={styles.segments}>
      {choices.map(choice => <BaseRadio.Root inputRef={choiceInput} key={choice.value} value={choice.value} disabled={choice.disabled} className={styles.segment}
        onClick={onReselect && choice.value === value ? () => onReselect(value) : undefined}>
        {value === choice.value && <motion.span aria-hidden="true" className={styles.segmentFill} layoutId="selection" transition={transition} />}
        <span className={styles.segmentLabel}>{choice.label}</span>
      </BaseRadio.Root>)}
    </RadioGroup>
  </LayoutGroup>
}

type FilterChipProps = { icon?: ReactNode; match?: 'any' | 'all' | 'exclude' | 'none'; description?: string; label: string; size?: 'compact' | 'default'; disabled?: boolean; palette?: import('./categorical-colors').CategoricalPalette } & (
  { selected: boolean; onSelect: () => void; onRemove?: never } |
  { onRemove: () => void; removeLabel: string; selected?: never; onSelect?: never }
)

export function FilterChip(props: FilterChipProps) {
  const { label, size = 'compact', disabled, palette } = props
  const colors = palette ? { '--chip-surface': `var(--category-${palette}-surface)`, '--chip-text': `var(--category-${palette}-text)` } as React.CSSProperties : undefined
  if (props.onRemove) return <span className={styles.removableChip} style={colors} data-size={size} data-disabled={disabled || undefined}>
    {label}
    <BaseButton type="button" aria-label={props.removeLabel} disabled={disabled} onClick={props.onRemove} className={styles.chipRemove}>
      <XIcon size={12} aria-hidden="true" />
    </BaseButton>
  </span>
  return <BaseButton type="button" className={styles.filterChip} data-match={props.match} aria-description={props.description} style={colors} data-size={size} aria-pressed={props.selected}
    disabled={disabled} onClick={props.onSelect}>
    {props.icon ?? (props.match ? <span className={styles.matchIcon} aria-hidden="true">
      {props.match === 'exclude' ? <MinusIcon /> : props.match === 'all' ? <PlusIcon /> : props.match === 'any' ? <CheckIcon /> : null}
    </span> : props.selected && !palette && <CheckIcon size={13} weight="bold" aria-hidden="true" />)}{label}
  </BaseButton>
}
