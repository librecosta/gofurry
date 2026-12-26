import { useImperativeHandle, useLayoutEffect, useRef, useState, type ComponentPropsWithRef } from 'react'
import { FieldFrame, type FieldProps } from './FieldFrame'
import styles from './TextField.module.scss'

export type TextareaProps = FieldProps &
  Omit<ComponentPropsWithRef<'textarea'>, 'children'> & {
    variant?: 'filled' | 'outline'
    resize?: 'vertical' | 'auto' | 'none'
    maxRows?: number
    showCount?: boolean
  }

function countRows(rows: number, fallback: number) {
  return Number.isFinite(rows) ? Math.max(2, Math.floor(rows)) : fallback
}

function fit(field: HTMLTextAreaElement, maxRows: number) {
  if (!field.clientWidth) return
  const css = getComputedStyle(field)
  const border = parseFloat(css.borderTopWidth) + parseFloat(css.borderBottomWidth)
  const limit = Math.ceil(
    maxRows * parseFloat(css.lineHeight) +
      parseFloat(css.paddingTop) +
      parseFloat(css.paddingBottom) +
      border,
  )
  const scroll = field.scrollTop
  field.style.overflowY = 'hidden'
  field.style.height = 'auto'
  const height = Math.ceil(field.scrollHeight + border)
  field.style.height = Math.min(height, limit) + 'px'
  if (height > limit) {
    field.style.overflowY = 'auto'
    field.scrollTop =
      document.activeElement === field && field.selectionStart === field.value.length
        ? field.scrollHeight
        : scroll
  }
}

export function Textarea({
  label,
  id,
  hideLabel,
  description,
  error,
  keepDescription,
  className,
  ref,
  variant = 'filled',
  resize = 'vertical',
  rows = 4,
  maxRows = 8,
  showCount,
  maxLength,
  onChange,
  value,
  defaultValue,
  ...props
}: TextareaProps) {
  const input = useRef<HTMLTextAreaElement>(null)
  useImperativeHandle(ref, () => input.current!, [])
  const min = countRows(rows, 4)
  const limit = Math.max(min, countRows(maxRows, 8))
  const auto = resize === 'auto'
  const counted = showCount && maxLength !== undefined && maxLength >= 0
  const [length, setLength] = useState(0)

  useLayoutEffect(() => {
    const node = input.current!
    if (counted) setLength(node.value.length)
    if (auto) fit(node, limit)
  }, [value, defaultValue, counted, auto, min, limit])

  useLayoutEffect(() => {
    if (!auto) return
    const node = input.current!
    let width = node.clientWidth
    const refresh = () => fit(node, limit)
    // Observe the containing width only. Height changes are the result of fitting.
    const observer = new ResizeObserver(([entry]) => {
      if (entry.contentRect.width !== width) {
        width = entry.contentRect.width
        refresh()
      }
    })
    observer.observe(node.parentElement!)
    document.fonts.addEventListener('loadingdone', refresh)
    return () => {
      observer.disconnect()
      document.fonts.removeEventListener('loadingdone', refresh)
      node.style.height = ''
      node.style.overflowY = ''
    }
  }, [auto, limit])

  useLayoutEffect(() => {
    const node = input.current!
    const form = node.form
    if (!form || (!auto && !counted)) return
    // The reset event precedes the browser restoring the default value.
    let frame = 0
    const reset = () => {
      cancelAnimationFrame(frame)
      frame = requestAnimationFrame(() => {
        if (counted) setLength(node.value.length)
        if (auto) fit(node, limit)
      })
    }
    form.addEventListener('reset', reset)
    return () => {
      cancelAnimationFrame(frame)
      form.removeEventListener('reset', reset)
    }
  }, [auto, limit, counted, props.form])

  const excess = counted && length > maxLength
  const counter = counted && (
    <span
      className={styles.count}
      data-level={excess ? 'over' : length >= maxLength * 0.9 ? 'near' : undefined}
    >
      {length} / {maxLength}
    </span>
  )
  return (
    <FieldFrame
      id={id}
      label={label}
      hideLabel={hideLabel}
      description={description}
      error={error}
      keepDescription={keepDescription}
      className={className}
      counter={counter}
      aria-invalid={excess || props['aria-invalid']}
      aria-describedby={props['aria-describedby']}
      aria-label={props['aria-label']}
      aria-labelledby={props['aria-labelledby']}
    >
      {control => (
        <div className={styles.field}>
          <textarea
            {...props}
            {...control}
            ref={input}
            rows={min}
            className={styles.control + ' ' + styles.area}
            data-variant={variant}
            data-resize={resize}
            data-invalid={String(control['aria-invalid']) === 'true' || undefined}
            data-disabled={props.disabled || undefined}
            data-readonly={props.readOnly || undefined}
            maxLength={maxLength}
            value={value}
            defaultValue={defaultValue}
            onChange={e => {
              if (value === undefined) {
                if (counted) setLength(e.currentTarget.value.length)
                if (auto) fit(e.currentTarget, limit)
              }
              onChange?.(e)
            }}
          />
          <span className={styles.marker} aria-hidden="true" />
        </div>
      )}
    </FieldFrame>
  )
}
