import { Radio as BaseRadio } from '@base-ui/react/radio'
import { RadioGroup as BaseGroup } from '@base-ui/react/radio-group'
import { useLayoutEffect, useRef, type ReactElement, type RefObject } from 'react'
import { useChoiceInput, useRadioGroup } from './useChoiceInput'
import styles from './SegmentedControl.module.scss'

export type SegmentOption<Value extends string> = { value: Value; disabled?: boolean; title?: string } & (
  { label: string; icon?: ReactElement } | { icon: ReactElement; 'aria-label': string; label?: never }
)
export type SegmentedControlProps<Value extends string> = Omit<
  BaseGroup.Props<NoInfer<Value>>,
  'children' | 'render' | 'className' | 'role'
> & {
  options: readonly SegmentOption<Value>[]
  label?: string
  className?: string
  layout?: 'content' | 'equal'
  size?: 'sm' | 'md' | 'lg'
} & ({ label: string } | { 'aria-label': string } | { 'aria-labelledby': string })

function Segment({ option }: { option: SegmentOption<string> }) {
  const input = useChoiceInput(undefined)
  const name = option.label ?? option['aria-label']
  if (!name?.trim()) throw new Error('A segment requires a label or accessible name')
  return (
    <BaseRadio.Root
      inputRef={input}
      value={option.value}
      disabled={option.disabled}
      className={styles.item}
      data-icon-only={!option.label || undefined}
      aria-label={name}
      title={option.title ?? (!option.label ? name : undefined)}
      render={(attributes, state) => (
        <span {...attributes} tabIndex={state.disabled ? -1 : attributes.tabIndex} />
      )}
    >
      {option.icon && (
        <span aria-hidden="true" className={styles.icon}>
          {option.icon}
        </span>
      )}
      {option.label && (
        <span aria-hidden="true" className={styles.text} data-label={option.label}>
          <span>{option.label}</span>
        </span>
      )}
    </BaseRadio.Root>
  )
}

// Only measure the selected item. Width changes affect the absolute indicator,
// never the text or the geometry of individual options.
function position(track: HTMLElement, indicator: HTMLElement, move: boolean) {
  const active = track.querySelector<HTMLElement>('[role="radio"][aria-checked="true"]')
  if (!active) {
    indicator.hidden = true
    return
  }
  const rect = active.getBoundingClientRect()
  // DOM rectangles include ancestor CSS zoom. The indicator uses local pixels.
  const zoom = track.currentCSSZoom || 1
  const width = rect.width / zoom + 'px'
  const x = (rect.left - track.getBoundingClientRect().left) / zoom
  const transform = 'translateX(' + x + 'px)'
  if (
    !indicator.hidden &&
    indicator.style.getPropertyValue('--segment-width') === width &&
    indicator.style.getPropertyValue('--segment-position') === transform
  )
    return
  indicator.style.transitionProperty =
    move && !indicator.hidden && indicator.style.getPropertyValue('--segment-width') ? '' : 'none'
  indicator.hidden = false
  indicator.style.setProperty('--segment-position', transform)
  indicator.style.setProperty('--segment-width', width)
}

function useIndicator(
  track: RefObject<HTMLDivElement | null>,
  value: string | null,
  options: readonly SegmentOption<string>[],
) {
  const indicator = useRef<HTMLSpanElement>(null)
  const previous = useRef(value)
  useLayoutEffect(() => {
    position(track.current!, indicator.current!, previous.current !== value)
    previous.current = value
  })
  useLayoutEffect(() => {
    const element = track.current!
    const slider = indicator.current!
    const observer = new ResizeObserver(() => position(element, slider, false))
    observer.observe(element)
    for (const item of element.querySelectorAll('[role="radio"]')) observer.observe(item)
    return () => observer.disconnect()
  }, [track, options])
  return indicator
}

export function SegmentedControl<Value extends string>({
  options,
  label,
  layout = 'content',
  className,
  size = 'md',
  defaultValue,
  ...props
}: SegmentedControlProps<Value>) {
  const group = useRadioGroup<Value>({
    ...props,
    defaultValue: defaultValue ?? options.find(option => !option.disabled)?.value,
  })
  const indicator = useIndicator(group.ref, group.value, options)
  if (!label?.trim() && !props['aria-label']?.trim() && !props['aria-labelledby']?.trim())
    throw new Error('SegmentedControl requires an accessible name')
  return (
    <BaseGroup<Value | null>
      {...group}
      aria-label={props['aria-label'] ?? label}
      className={[styles.track, className].filter(Boolean).join(' ')}
      data-size={size}
      data-layout={layout}
    >
      <span ref={indicator} className={styles.indicator} aria-hidden="true" />
      {options.map(option => (
        <Segment key={option.value} option={option} />
      ))}
    </BaseGroup>
  )
}
