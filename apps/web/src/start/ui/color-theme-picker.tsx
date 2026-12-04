import { Radio } from '@base-ui/react/radio'
import { RadioGroup } from '@base-ui/react/radio-group'
import { CheckIcon } from '@phosphor-icons/react/dist/ssr/Check'
import { readStartColorTheme, startColorThemes, type StartColorTheme } from '../color-theme'
import styles from './color-theme-picker.module.scss'

export function ColorThemePicker({ label, value, onChange }: {
  label: string
  value: StartColorTheme
  onChange: (value: StartColorTheme) => void
}) {
  return <RadioGroup aria-label={label} value={value} onValueChange={next => onChange(readStartColorTheme(next))} className={styles.group}>
    {startColorThemes.map(theme => <Radio.Root key={theme.value} value={theme.value} className={styles.option}>
      <span className={styles.swatch} data-color-swatch={theme.value} aria-hidden="true">
        <Radio.Indicator className={styles.indicator}><CheckIcon size={12} weight="bold" /></Radio.Indicator>
      </span>
      {theme.label}
    </Radio.Root>)}
  </RadioGroup>
}
