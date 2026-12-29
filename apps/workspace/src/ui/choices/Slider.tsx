import { Slider as BaseSlider } from '@base-ui/react/slider'
import { useLayoutEffect, useMemo, useRef, type ReactElement, type Ref } from 'react'
import { useFormValue } from './useChoiceInput'
import styles from './Slider.module.scss'

export type SliderProps = Pick<
  BaseSlider.Root.Props<number>,
  | 'id'
  | 'name'
  | 'form'
  | 'value'
  | 'defaultValue'
  | 'min'
  | 'max'
  | 'step'
  | 'largeStep'
  | 'disabled'
  | 'onValueChange'
  | 'onValueCommitted'
  | 'format'
  | 'locale'
  | 'aria-describedby'
> & {
  ref?: Ref<HTMLDivElement>
  className?: string
  size?: 'sm' | 'md'
  layout?: 'standard' | 'inline'
  icon?: ReactElement
  readOnly?: boolean
  showValue?: boolean
  formatValue?: (value: number) => string
} & ({ label: string; 'aria-label'?: never } | { label?: never; 'aria-label': string })

export function Slider({
  label,
  'aria-label': name,
  'aria-describedby': description,
  size = 'md',
  layout = 'standard',
  icon,
  ref,
  className,
  value,
  defaultValue,
  min = 0,
  max = 100,
  readOnly,
  showValue = true,
  formatValue,
  onValueChange,
  onValueCommitted,
  ...props
}: SliderProps) {
  const state = useFormValue(value, defaultValue ?? min, props.form, ref)
  const input = useRef<HTMLInputElement>(null)
  // Base UI forwards naming props to the range input, but not aria-readonly.
  useLayoutEffect(() => {
    const node = input.current!
    if (readOnly) node.setAttribute('aria-readonly', 'true')
    else node.removeAttribute('aria-readonly')
  }, [readOnly])

  // Base UI starts a track press on touch down, before the browser knows
  // whether the gesture will scroll the page. Defer taps until release.
  const touch = useRef<{
    x: number
    y: number
    scrolling?: boolean
    pending?: BaseSlider.Root.ChangeEventDetails
  } | null>(null)
  function change(next: number, details: BaseSlider.Root.ChangeEventDetails) {
    onValueChange?.(next, details)
    if (!details.isCanceled) state.update?.(next)
  }

  const inline = layout === 'inline'
  // Reserve both formatted endpoints so the rail stays put as digits change.
  const limits = useMemo(() => {
    if (!inline || !showValue) return
    const display = formatValue ?? new Intl.NumberFormat(props.locale, props.format).format
    return { start: display(min), end: display(max) }
  }, [inline, showValue, formatValue, props.locale, props.format, min, max])
  if (!(label ?? name)?.trim()) throw new Error('A slider requires a label or accessible name')
  const caption = (label || icon) && (
    <BaseSlider.Label className={styles.label}>
      {icon && (
        <span aria-hidden="true" className={styles.icon}>
          {icon}
        </span>
      )}
      {label && <span>{label}</span>}
    </BaseSlider.Label>
  )
  const output = showValue && (
    <BaseSlider.Value
      className={styles.value}
      aria-hidden="true"
      data-start={limits?.start}
      data-end={limits?.end}
    >
      {(formatted, values) => <span>{formatValue ? formatValue(values[0]) : formatted[0]}</span>}
    </BaseSlider.Value>
  )
  return (
    <BaseSlider.Root<number>
      {...props}
      ref={state.root}
      aria-label={name}
      className={[styles.slider, className].filter(Boolean).join(' ')}
      min={min}
      max={max}
      value={state.current}
      onValueChange={(next, details) => {
        if (readOnly) return details.cancel()
        if (details.reason === 'keyboard' || details.reason === 'input-change') touch.current = null
        if (touch.current) touch.current.pending = details
        else change(next, details)
      }}
      onValueCommitted={(next, details) => {
        const gesture = touch.current
        touch.current = null
        if (readOnly || gesture?.scrolling) return
        if (gesture?.pending) {
          change(next, gesture.pending)
          if (gesture.pending.isCanceled) return
        }
        onValueCommitted?.(next, details)
      }}
      data-size={size}
      data-layout={layout}
      data-readonly={readOnly || undefined}
    >
      {inline
        ? caption
        : (caption || output) && (
            <div className={styles.heading}>
              {caption}
              {output}
            </div>
          )}
      <BaseSlider.Control
        className={styles.control}
        onPointerDownCapture={event => {
          touch.current = event.pointerType === 'touch' ? { x: event.clientX, y: event.clientY } : null
        }}
        onPointerMoveCapture={event => {
          const start = touch.current
          if (!start || start.scrolling) return
          const dx = Math.abs(event.clientX - start.x)
          const dy = Math.abs(event.clientY - start.y)
          if (Math.max(dx, dy) < 4) return
          if (dy > dx) start.scrolling = true
          else touch.current = null
        }}
        onPointerCancelCapture={() => {
          if (touch.current) touch.current.scrolling = true
        }}
      >
        <BaseSlider.Track className={styles.track}>
          <BaseSlider.Indicator className={styles.fill} />
          <BaseSlider.Thumb
            className={styles.thumb}
            inputRef={input}
            aria-label={name}
            aria-describedby={description}
            getAriaValueText={formatValue && ((_, number) => formatValue(number))}
          />
        </BaseSlider.Track>
      </BaseSlider.Control>
      {inline && output}
    </BaseSlider.Root>
  )
}
