import { Radio } from '@base-ui/react/radio'
import { RadioGroup } from '@base-ui/react/radio-group'
import { CheckIcon } from '@phosphor-icons/react/dist/ssr/Check'
import { readStartColorTheme, startColorThemes, type StartColorTheme } from '../color-theme'
import { useStartMessages } from '../messages'
import styles from './color-theme-picker.module.scss'

export function ColorThemePicker({ label, value, onChange }: {
  label: string
  value: StartColorTheme
  onChange: (value: StartColorTheme) => void
}) {
  const { colorThemes } = useStartMessages()
  return <div className={styles.layout}>
    <RadioGroup aria-label={label} value={value} onValueChange={next => onChange(readStartColorTheme(next))} className={styles.group}>
      {startColorThemes.map(theme => <Radio.Root key={theme} value={theme} className={styles.option}>
        <span className={styles.swatch} data-color-swatch={theme} aria-hidden="true">
          <Radio.Indicator className={styles.indicator}><CheckIcon size={12} weight="bold" /></Radio.Indicator>
        </span>
        {colorThemes[theme]}
      </Radio.Root>)}
    </RadioGroup>
  </div>
}
