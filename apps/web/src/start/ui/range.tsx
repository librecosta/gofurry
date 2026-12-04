import { Slider } from '@base-ui/react/slider'
import styles from './range.module.scss'

export function StartSlider({ label, value, min, max, step, disabled, onChange }: {
  label: string; value: number; min: number; max: number; step?: number; disabled?: boolean; onChange: (value: number) => void
}) {
  return <Slider.Root min={min} max={max} step={step} value={value} disabled={disabled} onValueChange={onChange}>
    <div className={styles.lengthCaption}>
      <Slider.Label>{label}</Slider.Label>
      <span aria-hidden="true">{value}</span>
    </div>
    <Slider.Control className={styles.lengthControl}>
      <Slider.Track className={styles.lengthTrack}>
        <Slider.Indicator className={styles.lengthFill} />
        <Slider.Thumb className={styles.lengthThumb} />
      </Slider.Track>
    </Slider.Control>
  </Slider.Root>
}
