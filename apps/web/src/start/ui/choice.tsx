import { choiceInput } from '../../choice-input'
import type { ComponentProps, ReactNode, Ref } from 'react'
import { Radio } from '@base-ui/react/radio'
import { RadioGroup } from '@base-ui/react/radio-group'
import { Switch } from '@base-ui/react/switch'
import { Checkbox } from '@base-ui/react/checkbox'
import { CheckIcon } from '@phosphor-icons/react/dist/ssr/Check'
import { motion } from 'motion/react'
import { useStartMotion } from './motion'
import { cx } from '../../styles/classes'
import styles from './choice.module.scss'
import controls from './controls.module.scss'

type Choice<Value> = { value: Value; label: ReactNode; disabled?: boolean }

export function StartSegmentedControl<Value extends string>({ label, choices, value, onChange, wrap, indicator, groupRef }: {
  label: string; choices: readonly Choice<Value>[]; value: Value; onChange: (value: Value) => void
  wrap?: boolean; indicator?: 'appearance' | 'content'; groupRef?: Ref<HTMLDivElement>
}) {
  const transition = useStartMotion(0.4)
  const selected = choices.findIndex(choice => choice.value === value)
  return <RadioGroup ref={groupRef} aria-label={label} value={value} className={cx(styles.track, wrap && styles.materialTrack)}
    style={{ gridTemplateColumns: 'repeat(' + choices.length + ', minmax(0, 1fr))' }}
    onValueChange={next => {
      const choice = choices.find(item => item.value === next)
      if (choice) onChange(choice.value)
    }}>
    {selected >= 0 && <motion.span aria-hidden="true" data-settings-selection={indicator} className={styles.selection}
      style={{ width: 'calc((100% - 6px) / ' + choices.length + ')' }} initial={false} animate={{ x: selected * 100 + '%' }} transition={transition} />}
    {choices.map(({ value: key, label: name, disabled }) => <Radio.Root inputRef={choiceInput} key={key} value={key} disabled={disabled}
      data-theme-choice={indicator === 'appearance' ? key : undefined} className={cx(styles.radio, styles.segment)}>{name}</Radio.Root>)}
  </RadioGroup>
}

export function StartRadio({ className, checked, children, ...props }: Omit<ComponentProps<typeof Radio.Root>, 'className'> & { className?: string; checked: boolean }) {
  const transition = useStartMotion(0.3)
  return <Radio.Root inputRef={choiceInput} {...props} className={cx(styles.radio, styles.language, className)}>
    <span aria-hidden="true" className={styles.radioMark}><Radio.Indicator keepMounted className={styles.radioDot}
      render={<motion.span initial={false} animate={{ opacity: checked ? 1 : 0 }} transition={transition} />} /></span>
    {children}
  </Radio.Root>
}

export function StartSwitch({ checked, ...props }: Pick<ComponentProps<typeof Switch.Root>, 'checked' | 'onCheckedChange' | 'disabled' | 'aria-label'>) {
  const transition = useStartMotion(0.4)
  return <Switch.Root inputRef={choiceInput} {...props} checked={checked} className={styles.switch}>
    <Switch.Thumb className={styles.switchThumb} render={<motion.span initial={false} animate={{ x: checked ? 16 : 0 }} transition={transition} />} />
  </Switch.Root>
}

export function StartCheckbox(props: Omit<ComponentProps<typeof Checkbox.Root>, 'className' | 'children' | 'render'>) {
  return <Checkbox.Root inputRef={choiceInput} {...props} className={cx(controls.glass, styles.checkbox)}>
    <Checkbox.Indicator><CheckIcon size={12} weight="bold" aria-hidden="true" /></Checkbox.Indicator>
  </Checkbox.Root>
}
