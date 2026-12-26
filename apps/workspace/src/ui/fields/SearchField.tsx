import { useLayoutEffect, useImperativeHandle, useRef, useState } from 'react'
import { MagnifyingGlassIcon } from '@phosphor-icons/react/dist/csr/MagnifyingGlass'
import { XIcon } from '@phosphor-icons/react/dist/csr/X'
import { CircleNotchIcon } from '@phosphor-icons/react/dist/csr/CircleNotch'
import actions from '../actions/Actions.module.scss'
import { Kbd } from '../components/Kbd'
import { TextField, type TextFieldProps } from './TextField'
import styles from './TextField.module.scss'

export type SearchFieldProps = Omit<
  TextFieldProps,
  'type' | 'value' | 'defaultValue' | 'onChange' | 'leading' | 'trailing' | 'action'
> & {
  value: string
  onValueChange: (value: string) => void
  clearLabel?: string
  shortcut?: string
  loading?: boolean
}

export function SearchField({
  value,
  onValueChange,
  clearLabel = 'Clear search',
  shortcut,
  loading,
  ref,
  onKeyDown,
  onCompositionStart,
  onCompositionEnd,
  onBlur,
  ...props
}: SearchFieldProps) {
  const input = useRef<HTMLInputElement>(null)
  useImperativeHandle(ref, () => input.current!, [])
  const [draft, setDraft] = useState<string | null>(null)
  const [spinning, setSpinning] = useState(false)
  const composing = useRef(false)
  const last = useRef(value)
  const displayed = draft ?? value
  const editable = !props.disabled && !props.readOnly

  useLayoutEffect(() => {
    if (!loading) {
      setSpinning(false)
      return
    }
    const timer = window.setTimeout(() => setSpinning(true), 150)
    return () => window.clearTimeout(timer)
  }, [loading])

  useLayoutEffect(() => {
    last.current = value
  }, [value])

  // Some engines send a final input event after compositionend.
  function publish(next: string) {
    if (next === last.current) return
    last.current = next
    onValueChange(next)
  }
  function finish(next: string) {
    composing.current = false
    setDraft(null)
    publish(next)
  }
  function clear() {
    finish('')
    input.current?.focus()
  }
  return (
    <TextField
      {...props}
      ref={input}
      type="search"
      value={displayed}
      aria-busy={loading || props['aria-busy']}
      leading={
        loading && spinning ? (
          <CircleNotchIcon className={actions.spinner} color="var(--text-secondary)" />
        ) : (
          <MagnifyingGlassIcon />
        )
      }
      trailing={
        editable && !displayed && !loading && shortcut?.trim() ? (
          <Kbd className={styles.shortcut}>{shortcut}</Kbd>
        ) : undefined
      }
      action={editable && displayed ? { label: clearLabel, icon: <XIcon />, onClick: clear } : undefined}
      onChange={e => {
        if (composing.current) setDraft(e.currentTarget.value)
        else publish(e.currentTarget.value)
      }}
      onCompositionStart={e => {
        composing.current = true
        setDraft(e.currentTarget.value)
        onCompositionStart?.(e)
      }}
      onCompositionEnd={e => {
        finish(e.currentTarget.value)
        onCompositionEnd?.(e)
      }}
      onBlur={e => {
        if (composing.current) finish(e.currentTarget.value)
        onBlur?.(e)
      }}
      onKeyDown={e => {
        if (composing.current || e.nativeEvent.isComposing || e.nativeEvent.keyCode === 229) {
          if (e.key === 'Escape') {
            e.stopPropagation()
            if (!e.nativeEvent.isComposing) e.preventDefault()
          }
          return
        }
        onKeyDown?.(e)
        if (e.key !== 'Escape' || e.defaultPrevented || !editable || !displayed) return
        e.preventDefault()
        e.stopPropagation()
        clear()
      }}
    />
  )
}
