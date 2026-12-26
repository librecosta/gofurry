import { Autocomplete as Suggest } from '@base-ui/react/autocomplete'
import { Combobox as Base } from '@base-ui/react/combobox'
import { CaretDownIcon } from '@phosphor-icons/react/dist/csr/CaretDown'
import { CheckIcon } from '@phosphor-icons/react/dist/csr/Check'
import { CircleNotchIcon } from '@phosphor-icons/react/dist/csr/CircleNotch'
import { XIcon } from '@phosphor-icons/react/dist/csr/X'
import { useLayoutEffect, useRef, useState, type ReactElement, type Ref, type RefObject } from 'react'
import { IconButton } from '../actions/Actions'
import actions from '../actions/Actions.module.scss'
import { useFormValue } from '../choices/useChoiceInput'
import { FloatingSurface, floatingPosition } from '../floating/FloatingSurface'
import compact from '../floating/Menu.module.scss'
import { FieldFrame, type FieldProps } from './FieldFrame'
import type { SelectOption } from './Select'
import picker from './Select.module.scss'
import fields from './TextField.module.scss'
import styles from './Combobox.module.scss'

type CandidateProps = FieldProps & {
  name?: string
  form?: string
  required?: boolean
  disabled?: boolean
  readOnly?: boolean
  ref?: Ref<HTMLInputElement>
  placeholder?: string
  size?: 'sm' | 'md'
  variant?: 'filled' | 'outline'
  leading?: ReactElement
  clearable?: boolean
  clearLabel?: string
  filter?: 'local' | 'external'
  loading?: boolean
  loadingText?: string
  emptyText?: string
  suggestionError?: string
  open?: boolean
  defaultOpen?: boolean
  onOpenChange?: (open: boolean) => void
}

export type ComboboxProps = CandidateProps & {
  options: readonly SelectOption[]
  value?: string | null
  defaultValue?: string | null
  onValueChange?: (value: string | null) => void
  selectedOption?: SelectOption
  // null shows the committed label, '' is an editable empty search.
  query?: string | null
  onQueryChange?: (query: string | null) => void
  openLabel?: string
}

export type AutocompleteProps = CandidateProps & {
  options: readonly (string | SelectOption)[]
  value?: string
  defaultValue?: string
  onValueChange?: (value: string) => void
  openOnFocus?: boolean
}

function useCandidates(
  props: CandidateProps,
  items: readonly SelectOption[],
  input: RefObject<HTMLInputElement | null>,
) {
  const actionsRef = useRef<Base.Root.Actions>(null)
  const [local, setLocal] = useState(!!props.defaultOpen)
  const locked = props.disabled || props.readOnly
  const open = !locked && (props.open ?? local)
  // A fully clipped anchor hides the portal but would leave the list
  // owning virtual focus, including when a parent popover scrolls away.
  useLayoutEffect(() => {
    if (!open || !input.current) return
    const observer = new IntersectionObserver(([entry]) => {
      if (!entry.isIntersecting) actionsRef.current?.close()
    })
    observer.observe(input.current)
    return () => observer.disconnect()
  }, [open, input])

  function onOpenChange(next: boolean) {
    if (locked || next === open) return
    // Finish an interrupted exit before Base reuses the previous active row.
    if (next) actionsRef.current?.unmount()
    if (props.open === undefined) setLocal(next)
    props.onOpenChange?.(next)
  }
  return {
    open,
    onOpenChange,
    actionsRef,
    modal: false,
    disabled: props.disabled,
    readOnly: props.readOnly,
    items: props.loading || props.suggestionError ? [] : items,
    filter: props.filter === 'external' ? null : undefined,
  }
}

const labelOf = (item: SelectOption) => item.label
const sameValue = (item: SelectOption, selected: SelectOption) => item.value === selected.value

export function Combobox({
  options,
  selectedOption,
  value,
  defaultValue,
  onValueChange,
  query,
  onQueryChange,
  ref,
  openLabel = 'Open choices',
  ...props
}: ComboboxProps) {
  const selection = useFormValue<string | null, HTMLInputElement>(
    value,
    defaultValue ?? null,
    props.form,
    ref,
  )
  const root = useCandidates(props, options, selection.root)
  const [search, setSearch] = useState<string | null>(null)
  const draft = query === undefined ? search : query
  function changeQuery(next: string | null) {
    if (next === draft) return
    if (query === undefined) setSearch(next)
    onQueryChange?.(next)
  }

  // Keep only the current option across remote result windows. A new ID
  // must never borrow the previous selection's label.
  const last = useRef<SelectOption | null>(null)
  const selected =
    options.find(item => item.value === selection.current) ??
    (selectedOption?.value === selection.current ? selectedOption : null) ??
    (last.current?.value === selection.current ? last.current : null)
  const previous = useRef({ value: selection.current, open: root.open })
  useLayoutEffect(() => {
    last.current = selected
    if (previous.current.value !== selection.current || (previous.current.open && !root.open))
      changeQuery(null)
    previous.current = { value: selection.current, open: root.open }
  })
  const input = draft ?? selected?.label ?? ''
  return (
    <Base.Root<SelectOption>
      {...root}
      name={selected ? props.name : undefined}
      form={props.form}
      required={props.required && !selected}
      value={selected}
      isItemEqualToValue={sameValue}
      itemToStringLabel={labelOf}
      itemToStringValue={item => item.value}
      inputValue={input}
      onInputValueChange={(text, details) => {
        if (details.reason !== 'input-change') return
        changeQuery(text)
        // Base skips opening for a blank edit. Keep this reversible too.
        if (!root.open && !text.trim()) root.onOpenChange(true)
      }}
      onValueChange={(item, details) => {
        // Deleting a query is not an instruction to delete a committed choice.
        if (details.reason !== 'item-press' && details.reason !== 'clear-press') return details.cancel()
        const next = item?.value ?? null
        if (next !== selection.current) {
          last.current = item
          selection.update?.(next)
          onValueChange?.(next)
        }
        changeQuery(null)
      }}
    >
      <Candidates
        {...props}
        ref={selection.root}
        open={root.open}
        openLabel={openLabel}
        clearLabel={props.clearLabel ?? 'Clear selection'}
        selected={!!selected}
        leading={props.leading ?? selected?.icon}
        text={input}
        match={draft ?? ''}
      />
    </Base.Root>
  )
}

export function Autocomplete({
  options,
  value,
  defaultValue,
  onValueChange,
  ref,
  openOnFocus = false,
  ...props
}: AutocompleteProps) {
  const text = useFormValue(value, defaultValue ?? '', props.form, ref)
  const items = options.map(item => (typeof item === 'string' ? { value: item, label: item } : item))
  const root = useCandidates(props, items, text.root)
  return (
    <Suggest.Root<SelectOption>
      {...root}
      name={props.name}
      required={props.required}
      value={text.current}
      itemToStringValue={labelOf}
      openOnInputClick={openOnFocus}
      onValueChange={(next, details) => {
        if (details.reason === 'escape-key' || next === text.current) return
        text.update?.(next)
        onValueChange?.(next)
      }}
    >
      <Candidates
        {...props}
        ref={text.root}
        open={root.open}
        text={text.current}
        match={text.current}
        onFocusOpen={openOnFocus ? () => root.onOpenChange(true) : undefined}
      />
    </Suggest.Root>
  )
}

function matchLabel(label: string, query: string) {
  if (!query) return label
  const start = label.toLowerCase().indexOf(query.toLowerCase())
  if (start < 0) return label
  const end = start + query.length
  return (
    <>
      {label.slice(0, start)}
      <strong>{label.slice(start, end)}</strong>
      {label.slice(end)}
    </>
  )
}

function Feedback({
  loading,
  loadingText = 'Loading…',
  suggestionError,
  emptyText = 'No matches',
}: CandidateProps) {
  const [show, setShow] = useState(false)
  useLayoutEffect(() => {
    if (!loading) {
      setShow(false)
      return
    }
    const timer = window.setTimeout(() => setShow(true), 150)
    return () => window.clearTimeout(timer)
  }, [loading])
  return (
    <div className={styles.feedback}>
      {loading
        ? show && (
            <>
              <CircleNotchIcon className={actions.spinner} aria-hidden="true" />
              {loadingText}
            </>
          )
        : suggestionError || emptyText}
    </div>
  )
}

// Autocomplete shares Base UI's combobox parts. Only its root owns free text.
function Candidates({
  text,
  match,
  selected,
  openLabel,
  onFocusOpen,
  ref,
  size = 'md',
  variant = 'filled',
  leading,
  clearable = true,
  clearLabel = 'Clear input',
  placeholder,
  required,
  disabled,
  readOnly,
  loading,
  loadingText,
  emptyText,
  suggestionError,
  filter,
  open,
  form,
  ...frame
}: CandidateProps & {
  text: string
  match: string
  selected?: boolean
  openLabel?: string
  onFocusOpen?: () => void
}) {
  const composing = useRef(false)
  const replace = useRef(false)
  const editable = !disabled && !readOnly
  return (
    <FieldFrame {...frame} required={required}>
      {control => (
        <div className={fields.field} data-size={size}>
          <Base.InputGroup
            className={fields.control + ' ' + styles.control}
            data-variant={variant}
            data-invalid={String(control['aria-invalid']) === 'true' || undefined}
          >
            {leading && <span aria-hidden="true">{leading}</span>}
            <Base.Input
              {...control}
              // Base hides siblings of an expanded input from the accessibility tree,
              // including a visually hidden label outside InputGroup.
              aria-label={control['aria-label'] ?? (control['aria-labelledby'] ? undefined : frame.label)}
              ref={ref}
              form={form}
              placeholder={placeholder}
              aria-required={required || undefined}
              aria-busy={loading || undefined}
              onFocus={event => {
                if (!editable) return
                if (!(
                  event.relatedTarget instanceof Node &&
                  event.currentTarget.parentElement?.contains(event.relatedTarget)
                ))
                  onFocusOpen?.()
                if (selected && !match) {
                  replace.current = true
                  event.currentTarget.select()
                }
              }}
              onPointerDown={() => {
                replace.current = false
              }}
              onClick={event => {
                const input = event.currentTarget
                if (replace.current && input.selectionStart === input.selectionEnd) input.select()
              }}
              onBlur={() => {
                replace.current = false
                composing.current = false
              }}
              onCompositionStart={() => {
                composing.current = true
              }}
              onCompositionEnd={() => {
                composing.current = false
              }}
              onKeyDown={event => {
                // WebKit can collapse the initial selection after a focus click.
                const input = event.currentTarget
                if (
                  replace.current &&
                  !composing.current &&
                  !event.nativeEvent.isComposing &&
                  input.selectionStart === input.selectionEnd &&
                  event.key.length === 1 &&
                  !event.ctrlKey &&
                  !event.metaKey &&
                  !event.altKey
                )
                  input.select()
                replace.current = false
                if (composing.current || event.nativeEvent.isComposing || event.nativeEvent.keyCode === 229) {
                  event.preventBaseUIHandler()
                  if (event.key === 'Enter') event.preventDefault()
                  if (event.key === 'Escape' || event.key === 'Enter') event.stopPropagation()
                } else if ((!open && event.key === 'Escape') || event.key === 'Home' || event.key === 'End') {
                  // Escape on a closed field belongs to its parent, Home/End to the editor.
                  event.preventBaseUIHandler()
                }
              }}
            />
            {clearable && editable && (text !== '' || selected) && (
              <Base.Clear
                keepMounted
                tabIndex={selected === false ? -1 : 0}
                render={
                  <IconButton className={styles.clear} size="xs" aria-label={clearLabel}>
                    <XIcon />
                  </IconButton>
                }
              />
            )}
            {openLabel && (
              <Base.Trigger className={styles.trigger} aria-label={openLabel} disabled={!editable}>
                <CaretDownIcon aria-hidden="true" />
              </Base.Trigger>
            )}
          </Base.InputGroup>
          <Base.Portal data-workspace-design="">
            <Base.Positioner {...floatingPosition} align="start">
              <Base.Popup
                render={<FloatingSurface />}
                className={compact.panel + ' ' + picker.popup + ' ' + styles.popup}
              >
                <Base.Empty>
                  <Feedback {...{ loading, loadingText, emptyText, suggestionError }} />
                </Base.Empty>
                <Base.List
                  aria-label={control['aria-label'] ?? frame.label}
                  aria-labelledby={control['aria-labelledby']}
                  className={styles.list}
                >
                  {(item: SelectOption) => (
                    <Base.Item
                      key={item.value}
                      value={item}
                      aria-label={item.label}
                      disabled={item.disabled}
                      className={compact.item}
                    >
                      {item.icon && (
                        <span className={compact.icon} aria-hidden="true">
                          {item.icon}
                        </span>
                      )}
                      <span className={compact.text}>
                        {matchLabel(item.label, filter === 'external' ? '' : match.trim())}
                      </span>
                      {openLabel && (
                        <span className={compact.check} aria-hidden="true">
                          <CheckIcon />
                        </span>
                      )}
                    </Base.Item>
                  )}
                </Base.List>
              </Base.Popup>
            </Base.Positioner>
          </Base.Portal>
        </div>
      )}
    </FieldFrame>
  )
}
