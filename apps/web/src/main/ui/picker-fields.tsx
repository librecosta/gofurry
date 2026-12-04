import { useRef, useState } from 'react'
import { Select } from '@base-ui/react/select'
import { Combobox } from '@base-ui/react/combobox'
import { CaretDownIcon } from '@phosphor-icons/react/dist/ssr/CaretDown'
import { CheckIcon } from '@phosphor-icons/react/dist/ssr/Check'
import { MagnifyingGlassIcon } from '@phosphor-icons/react/dist/ssr/MagnifyingGlass'
import { XIcon } from '@phosphor-icons/react/dist/ssr/X'
import { AnimatePresence, motion, useIsPresent } from 'motion/react'
import { useMotionTiming } from '../../motion'
import { cx } from '../../styles/classes'
import { FieldFrame, isImeKey, useFieldControl, type FieldProps } from './fields'
import styles from './fields.module.scss'

export type FieldOption = { value: string; label: string; disabled?: boolean }
type PickerFieldProps = FieldProps & { options: readonly FieldOption[]; placeholder?: string }

export function useFieldPopupMotion() {
  const transition = useMotionTiming(0.16, [0.2, 0, 0.3, 1])
  return { initial: { opacity: 0 }, animate: { opacity: 1 }, exit: { opacity: 0 }, transition }
}

type SelectFieldProps = PickerFieldProps & Pick<Select.Root.Props<string>,
  'name' | 'form' | 'autoComplete' | 'value' | 'defaultValue' | 'onValueChange' | 'disabled' | 'readOnly' | 'required'>

export function SelectField({ id, label, description, error, options, size, placeholder, ...props }: SelectFieldProps) {
  const [open, setOpen] = useState(false)
  const actions = useRef<Select.Root.Actions>(null)
  const control = useFieldControl({ id, description, error })

  return <Select.Root<string> {...props} items={options} modal={false} open={open} actionsRef={actions}
    onOpenChange={(next, details) => { if (!next) details.preventUnmountOnClose(); setOpen(next) }}>
    <FieldFrame id={control.id} label={label} description={description} error={error}>
      <Select.Trigger {...control} aria-labelledby={control.id + '-label'} data-size={size} className={cx(styles.control, styles.selectTrigger)}>
        <Select.Value placeholder={placeholder} className={styles.selectValue} />
        <Select.Icon className={styles.triggerIcon}><CaretDownIcon size={15} aria-hidden="true" /></Select.Icon>
      </Select.Trigger>
    </FieldFrame>
    <Select.Portal>
      <AnimatePresence onExitComplete={() => { if (!open) actions.current?.unmount() }}>
        {open && <SelectOptions options={options} />}
      </AnimatePresence>
    </Select.Portal>
  </Select.Root>
}

function SelectOptions({ options }: { options: readonly FieldOption[] }) {
  const present = useIsPresent()
  const animation = useFieldPopupMotion()
  return <Select.Positioner align="start" sideOffset={4} collisionPadding={8} alignItemWithTrigger={false}
    className={styles.positioner} inert={!present} aria-hidden={!present || undefined}>
    <Select.Popup className={styles.popup} render={<motion.div {...animation} />}>
      <Select.List>
        {options.map(option => <Select.Item key={option.value} value={option.value} disabled={option.disabled} className={styles.option}>
          <Select.ItemIndicator className={styles.indicator}><CheckIcon size={14} weight="bold" aria-hidden="true" /></Select.ItemIndicator>
          <Select.ItemText className={styles.optionText}>{option.label}</Select.ItemText>
        </Select.Item>)}
      </Select.List>
    </Select.Popup>
  </Select.Positioner>
}

type ComboboxFieldProps = PickerFieldProps & Pick<Combobox.Root.Props<FieldOption>,
  'name' | 'form' | 'value' | 'defaultValue' | 'onValueChange' | 'inputValue' | 'onInputValueChange' | 'filter' | 'disabled' | 'readOnly' | 'required'> & {
  loading?: boolean
  emptyText?: string
  loadingText?: string
  clearLabel?: string
  openLabel?: string
}

export function ComboboxField({
  id, label, description, error, options, size, placeholder, loading,
  emptyText = 'No matches', loadingText = 'Loading choices…', clearLabel = 'Clear selection', openLabel = 'Show choices',
  onInputValueChange, ...props
}: ComboboxFieldProps) {
  const [open, setOpen] = useState(false)
  const [query, setQuery] = useState('')
  const composing = useRef(false)
  const actions = useRef<Combobox.Root.Actions>(null)
  const control = useFieldControl({ id, description, error })

  return <Combobox.Root<FieldOption> {...props} items={options} autoHighlight open={open} actionsRef={actions}
    isItemEqualToValue={(option, value) => option.value === value.value}
    onInputValueChange={(next, details) => { setQuery(next); onInputValueChange?.(next, details) }}
    onOpenChange={(next, details) => { if (!next) details.preventUnmountOnClose(); setOpen(next) }}>
    <FieldFrame id={control.id} label={label} description={description} error={error}>
      <Combobox.InputGroup className={cx(styles.control, styles.group)} data-size={size}
        data-disabled={props.disabled ? '' : undefined} data-popup-open={open ? '' : undefined} data-invalid={error ? '' : undefined}>
        <MagnifyingGlassIcon className={styles.groupIcon} size={18} aria-hidden="true" />
        <Combobox.Input {...control} className={styles.input} placeholder={placeholder} aria-busy={loading || undefined}
          onCompositionStart={() => { composing.current = true }}
          onCompositionEnd={() => { composing.current = false }}
          onKeyDown={event => {
            if (!isImeKey(event, composing.current)) return
            event.preventBaseUIHandler()
            if (event.key === 'Enter') event.preventDefault()
          }} />
        {!props.readOnly && <Combobox.Clear keepMounted tabIndex={0} className={styles.comboClear} aria-label={clearLabel}
          data-has-query={(props.inputValue ?? query) ? '' : undefined}>
          <XIcon size={14} aria-hidden="true" />
        </Combobox.Clear>}
        <Combobox.Trigger className={styles.fieldAction} aria-label={openLabel} disabled={props.readOnly}>
          <CaretDownIcon size={15} aria-hidden="true" />
        </Combobox.Trigger>
      </Combobox.InputGroup>
    </FieldFrame>
    <Combobox.Portal keepMounted>
      <AnimatePresence onExitComplete={() => { if (!open) actions.current?.unmount() }}>
        {open && <ComboboxOptions loading={loading} emptyText={emptyText} loadingText={loadingText} />}
      </AnimatePresence>
    </Combobox.Portal>
  </Combobox.Root>
}

function ComboboxOptions({ loading, emptyText, loadingText }: { loading?: boolean; emptyText: string; loadingText: string }) {
  const present = useIsPresent()
  const animation = useFieldPopupMotion()
  return <Combobox.Positioner align="start" sideOffset={4} collisionPadding={8}
    className={styles.positioner} inert={!present} aria-hidden={!present || undefined}>
    <Combobox.Popup className={styles.popup} render={<motion.div {...animation} />}>
      {loading
        ? <Combobox.Status className={styles.feedback}>{loadingText}</Combobox.Status>
        : <Combobox.Empty className={styles.feedback}>{emptyText}</Combobox.Empty>}
      <Combobox.List>
        {(option: FieldOption) => <Combobox.Item key={option.value} value={option} disabled={option.disabled} className={styles.option}>
          <Combobox.ItemIndicator className={styles.indicator}><CheckIcon size={14} weight="bold" aria-hidden="true" /></Combobox.ItemIndicator>
          <span className={styles.optionText}>{option.label}</span>
        </Combobox.Item>}
      </Combobox.List>
    </Combobox.Popup>
  </Combobox.Positioner>
}
