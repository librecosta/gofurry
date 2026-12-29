import { Combobox as Base } from '@base-ui/react/combobox'
import { XIcon } from '@phosphor-icons/react/dist/csr/X'
import { useLayoutEffect, useRef, useState } from 'react'
import { useFormValue } from '../choices/useChoiceInput'
import chip from '../choices/FilterChip.module.scss'
import {
  CandidateList,
  guardEditorKey,
  useCandidates,
  type Candidate,
  type CandidateAction,
  type CandidateProps,
} from './Candidates'
import { FieldFrame } from './FieldFrame'
import type { SelectOption } from './Select'
import fields from './TextField.module.scss'
import styles from './MultiSelect.module.scss'

export type MultiSelectProps = CandidateProps & {
  options: readonly SelectOption[]
  selectedOptions?: readonly SelectOption[]
  value?: readonly string[]
  defaultValue?: readonly string[]
  onValueChange?: (values: string[]) => void
  inputValue?: string
  onInputValueChange?: (query: string) => void
  maxSelected?: number
  limitText?: string
  removeLabel?: (label: string) => string
  action?: CandidateAction
  persistent?: boolean
  layout?: 'inline' | 'detached'
}

const empty: readonly string[] = []
const isOption = (item: Candidate): item is SelectOption => !('onActivate' in item)
const same = (a: Candidate, b: Candidate) => a === b || (isOption(a) && isOption(b) && a.value === b.value)

export function MultiSelect({
  options,
  selectedOptions,
  value,
  defaultValue = empty,
  onValueChange,
  inputValue,
  onInputValueChange,
  maxSelected,
  limitText,
  removeLabel = label => 'Remove ' + label,
  action,
  persistent = false,
  layout = 'detached',
  ref,
  size = 'md',
  variant = 'filled',
  ...props
}: MultiSelectProps) {
  const selection = useFormValue<readonly string[], HTMLInputElement>(value, defaultValue, props.form, ref)
  const chosen = new Set(selection.current)
  const ids = [...chosen]
  const full = maxSelected !== undefined && ids.length >= maxSelected
  const locked = props.disabled || props.readOnly
  const detached = layout === 'detached'
  const group = useRef<HTMLDivElement>(null)
  const editor = useRef<HTMLDivElement>(null)
  const anchor = detached ? editor : group
  const tokens = useRef<HTMLDivElement>(null)
  const composing = useRef(false)
  const keyboardAction = useRef(false)
  const [pending, setPending] = useState<string>()
  const [search, setSearch] = useState('')
  const query = inputValue ?? search
  const last = ids[ids.length - 1]
  const marked = pending !== undefined && pending === last && !query && !locked

  // Retain only selected records between external result windows.
  const previous = useRef(new Map<string, SelectOption>())
  const available = new Map(options.map(option => [option.value, option]))
  const selected = ids.map(
    value =>
      available.get(value) ??
      selectedOptions?.find(option => option.value === value) ??
      previous.current.get(value) ?? { value, label: '…' },
  )
  useLayoutEffect(() => {
    previous.current = new Map(selected.map(item => [item.value, item]))
  })

  const items: Candidate[] = [...available.values()].map(item =>
    full && !chosen.has(item.value) ? { ...item, disabled: true } : item,
  )
  if (action && !full && !locked) items.push(action)
  const root = useCandidates(props, items, anchor)
  const { contains } = Base.useFilter({ multiple: true })
  const wasOpen = useRef(root.open)
  useLayoutEffect(() => {
    if (wasOpen.current && !root.open) changeQuery('')
    wasOpen.current = root.open
    if (pending !== undefined && !marked) setPending(undefined)
  })

  function revealEnd() {
    const area = detached ? tokens.current : tokens.current?.parentElement
    if (area) area.scrollTop = area.scrollHeight
  }
  useLayoutEffect(() => {
    const focus = document.activeElement
    if (marked || selection.root.current === focus || (!detached && !tokens.current?.contains(focus)))
      revealEnd()
  }, [marked, last, ids.length, detached, query])

  function changeQuery(next: string) {
    setPending(undefined)
    if (next === query) return
    if (inputValue === undefined) setSearch(next)
    onInputValueChange?.(next)
  }
  function commit(next: string[]) {
    setPending(undefined)
    if (locked || (full && next.length > ids.length)) return
    selection.update?.(next)
    onValueChange?.(next)
    if (next.length > ids.length) changeQuery('')
  }
  const state = {
    className: fields.control,
    'data-variant': variant,
    'data-disabled': props.disabled || undefined,
    'data-readonly': props.readOnly || undefined,
    'data-invalid': !!props.error || String(props['aria-invalid']) === 'true' || undefined,
  }
  const limit = full ? (limitText ?? 'Select up to ' + maxSelected) : undefined
  return (
    <Base.Root<Candidate, true>
      {...root}
      multiple
      inline={persistent && !locked}
      open={(persistent && !locked) || root.open}
      name={props.name}
      form={props.form}
      required={props.required}
      value={selected}
      isItemEqualToValue={same}
      itemToStringLabel={item => item.label}
      itemToStringValue={item => (isOption(item) ? item.value : '')}
      filter={
        props.filter === 'external'
          ? null
          : (item, text) => !isOption(item) || contains(item.label, text.trim())
      }
      inputValue={query}
      onOpenChange={(next, details) => {
        if (persistent) return details.cancel()
        root.onOpenChange(next)
      }}
      onInputValueChange={(next, details) => {
        if (details.reason === 'input-change' && !locked) {
          changeQuery(next)
          if (!persistent && !root.open && !next.trim()) root.onOpenChange(true)
        }
      }}
      onItemHighlighted={(item, details) => {
        // Base can emit a second, passive highlight when item references change.
        if (!item || isOption(item) || details.reason === 'pointer') keyboardAction.current = false
        else if (details.reason === 'keyboard') keyboardAction.current = true
      }}
      onValueChange={(next, details) => {
        // Keep the list open after filtered picks. The action never joins the form value.
        details.cancel()
        if (locked || details.reason === 'escape-key' || composing.current) return
        const tail = next[next.length - 1]
        if (tail && !isOption(tail)) {
          if (!full && (details.event.type !== 'keydown' || keyboardAction.current)) tail.onActivate()
          return
        }
        if (persistent && details.reason === 'item-press')
          selection.root.current?.focus({ preventScroll: true })
        commit(next.filter(isOption).map(item => item.value))
      }}
    >
      <FieldFrame
        {...props}
        counterAtLabel
        counter={
          maxSelected !== undefined && (
            <span className={fields.count} aria-live="polite">
              {limit && <span className={styles.limit}>{limit}</span>}
              {ids.length} / {maxSelected}
            </span>
          )
        }
      >
        {control => (
          <div className={fields.field} data-size={size}>
            <Base.InputGroup
              ref={group}
              {...(!detached && state)}
              className={detached ? styles.detached : fields.control + ' ' + styles.inline}
              onPointerDownCapture={() => setPending(undefined)}
            >
              <Base.Chips
                aria-labelledby={props['aria-labelledby']}
                aria-label={props['aria-label'] ?? props.label}
                className={styles.chips}
                data-filled={selected.length > 0 || undefined}
              >
                <span className={fields.hidden} aria-live="polite">
                  {marked && removeLabel(selected[selected.length - 1]!.label)}
                </span>
                <div ref={tokens} className={styles.tokens}>
                  {selected.map(item => (
                    <Base.Chip
                      key={item.value}
                      data-size="sm"
                      data-removable={!locked || undefined}
                      className={chip.chip + ' ' + styles.token}
                      data-pending={(marked && pending === item.value) || undefined}
                      onKeyDown={event => {
                        if (
                          (event.repeat || event.nativeEvent.isComposing) &&
                          (event.key === 'Backspace' || event.key === 'Delete')
                        ) {
                          event.preventDefault()
                          event.preventBaseUIHandler()
                        }
                      }}
                    >
                      <span className={chip.text}>{item.label}</span>
                      {!locked && (
                        <Base.ChipRemove
                          className={chip.remove + ' ' + styles.remove}
                          aria-label={removeLabel(item.label)}
                        >
                          <XIcon aria-hidden="true" />
                        </Base.ChipRemove>
                      )}
                    </Base.Chip>
                  ))}
                </div>
                <div ref={editor} {...(detached ? state : { className: styles.editor })}>
                  <Base.Input
                    {...control}
                    ref={selection.root}
                    aria-label={
                      control['aria-label'] ?? (control['aria-labelledby'] ? undefined : props.label)
                    }
                    form={props.form}
                    aria-busy={props.loading || undefined}
                    placeholder={locked && ids.length ? undefined : props.placeholder}
                    onFocus={() => {
                      if (!detached) revealEnd()
                    }}
                    onBlur={() => {
                      composing.current = false
                      setPending(undefined)
                    }}
                    onCompositionStart={() => {
                      composing.current = true
                      setPending(undefined)
                    }}
                    onCompositionEnd={() => {
                      composing.current = false
                    }}
                    onKeyDown={event => {
                      if (guardEditorKey(event, composing.current, root.open) || locked) return
                      if (event.key === 'ArrowLeft' && event.currentTarget.selectionEnd)
                        event.preventBaseUIHandler()
                      if (event.key === 'Backspace' && !event.currentTarget.value && last !== undefined) {
                        event.preventBaseUIHandler()
                        event.preventDefault()
                        if (event.repeat || event.metaKey || event.ctrlKey || event.altKey || event.shiftKey)
                          return
                        if (marked) commit(ids.slice(0, -1))
                        else setPending(last)
                        return
                      }
                      if (event.key === 'Escape' && (marked || (persistent && query))) {
                        event.preventBaseUIHandler()
                        event.preventDefault()
                        event.stopPropagation()
                        changeQuery('')
                      }
                      setPending(undefined)
                    }}
                  />
                </div>
              </Base.Chips>
            </Base.InputGroup>
            <CandidateList
              {...props}
              anchor={anchor}
              label={control['aria-label'] ?? props.label}
              labelledBy={control['aria-labelledby']}
              persistent={persistent && !locked}
              check
              match={query}
            />
          </div>
        )}
      </FieldFrame>
    </Base.Root>
  )
}
