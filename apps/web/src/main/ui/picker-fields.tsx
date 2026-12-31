import { useRef, useState, type ReactNode } from 'react'
import { Select } from '@base-ui/react/select'
import { Combobox } from '@base-ui/react/combobox'
import { CaretDownIcon } from '@phosphor-icons/react/dist/ssr/CaretDown'
import { CheckIcon } from '@phosphor-icons/react/dist/ssr/Check'
import { MagnifyingGlassIcon } from '@phosphor-icons/react/dist/ssr/MagnifyingGlass'
import { XIcon } from '@phosphor-icons/react/dist/ssr/X'
import { AnimatePresence, motion, useIsPresent } from 'motion/react'
import { cx } from '../../styles/classes'
import { FieldFrame, isImeKey, useFieldControl, type FieldProps } from './fields'
import { useOverlayMotion, useOverlayState } from './overlay-motion'
import styles from './fields.module.scss'
import overlay from './overlays.module.scss'

export type FieldOption = { value: string; label: string; disabled?: boolean }
type PickerFieldProps = FieldProps & { options: readonly FieldOption[]; placeholder?: string }

type SelectFieldProps = PickerFieldProps & { hideLabel?: boolean } & Pick<Select.Root.Props<string>,
  'name' | 'form' | 'autoComplete' | 'value' | 'defaultValue' | 'onValueChange' | 'disabled' | 'readOnly' | 'required'>

export function SelectField({ id, label, description, error, options, size, placeholder, hideLabel, ...props }: SelectFieldProps) {
  const { open, actionsRef, onOpenChange, finishExit } = useOverlayState<Select.Root.Actions>()
  const control = useFieldControl({ id, description, error })

  return <Select.Root<string> {...props} items={options} modal={false} open={open} actionsRef={actionsRef} onOpenChange={onOpenChange}>
    <FieldFrame id={control.id} label={label} description={description} error={error} hideLabel={hideLabel}>
      <Select.Trigger {...control} aria-labelledby={control.id + '-label'} data-size={size} className={cx(styles.control, styles.selectTrigger)}>
        {size === 'compact' && <>
          {placeholder && <span className={styles.selectMeasure} aria-hidden>{placeholder}</span>}
          {options.map(option => <span key={option.value} className={styles.selectMeasure} aria-hidden>{option.label}</span>)}
        </>}
        <Select.Value placeholder={placeholder} className={styles.selectValue} />
        <Select.Icon className={styles.triggerIcon}><CaretDownIcon size={15} aria-hidden="true" /></Select.Icon>
      </Select.Trigger>
    </FieldFrame>
    <Select.Portal>
      <AnimatePresence onExitComplete={finishExit}>
        {open && <SelectOptions options={options} />}
      </AnimatePresence>
    </Select.Portal>
  </Select.Root>
}

function SelectOptions({ options }: { options: readonly FieldOption[] }) {
  const present = useIsPresent()
  const animation = useOverlayMotion()
  return <Select.Positioner align="start" sideOffset={4} collisionPadding={8} alignItemWithTrigger={false}
    className={cx(overlay.positioner, overlay.selectPositioner)} inert={!present}>
    <Select.Popup className={cx(overlay.surface, overlay.options)} render={<motion.div {...animation} />}>
      <Select.List>
        {options.map(option => <Select.Item key={option.value} value={option.value} label={option.label} disabled={option.disabled}
          className={cx(overlay.option, overlay.selectOption)}>
          <Select.ItemIndicator className={overlay.optionIcon}><CheckIcon size={14} weight="bold" aria-hidden="true" /></Select.ItemIndicator>
          <span className={overlay.selectOptionMeasure} aria-hidden>{option.label}</span>
          <Select.ItemText className={overlay.optionLabel}>{option.label}</Select.ItemText>
        </Select.Item>)}
      </Select.List>
    </Select.Popup>
  </Select.Positioner>
}

type ComboboxFieldProps = PickerFieldProps & Pick<Combobox.Root.Props<FieldOption>,
  'name' | 'form' | 'value' | 'defaultValue' | 'onValueChange' | 'inputValue' | 'onInputValueChange' | 'filter' | 'disabled' | 'readOnly' | 'required'> & {
  renderOption?: (option: FieldOption) => ReactNode
  onComposingChange?: (active: boolean) => void
  leading?: ReactNode
  loading?: boolean
  emptyText?: string
  loadingText?: string
  clearLabel?: string
  openLabel?: string
}

export function ComboboxField({
  id, label, description, error, options, size, placeholder, loading,
  emptyText = 'No matches', loadingText = 'Loading choices…', clearLabel = 'Clear selection', openLabel = 'Show choices',
  onInputValueChange, onComposingChange, renderOption, leading, ...props
}: ComboboxFieldProps) {
  const { open, actionsRef, onOpenChange, finishExit } = useOverlayState<Combobox.Root.Actions>()
  const [query, setQuery] = useState('')
  const composing = useRef(false)
  const control = useFieldControl({ id, description, error })

  return <Combobox.Root<FieldOption> {...props} items={options} autoHighlight open={open} actionsRef={actionsRef}
    isItemEqualToValue={(option, value) => option.value === value.value}
    onInputValueChange={(next, details) => { setQuery(next); onInputValueChange?.(next, details) }}
    onOpenChange={onOpenChange}>
    <FieldFrame id={control.id} label={label} description={description} error={error}>
      <Combobox.InputGroup className={cx(styles.control, styles.group)} data-size={size}
        data-disabled={props.disabled ? '' : undefined} data-popup-open={open ? '' : undefined} data-invalid={error ? '' : undefined}>
        {leading ?? <MagnifyingGlassIcon className={styles.groupIcon} size={18} aria-hidden="true" />}
        <Combobox.Input {...control} className={styles.input} placeholder={placeholder} aria-busy={loading || undefined}
          onCompositionStart={() => { composing.current = true; onComposingChange?.(true) }}
          onCompositionEnd={() => { composing.current = false; onComposingChange?.(false) }}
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
      <AnimatePresence onExitComplete={finishExit}>
        {open && <ComboboxOptions renderOption={renderOption} loading={loading} emptyText={emptyText} loadingText={loadingText} />}
      </AnimatePresence>
    </Combobox.Portal>
  </Combobox.Root>
}

function ComboboxOptions({ loading, emptyText, loadingText, renderOption }: {
  renderOption?: ComboboxFieldProps['renderOption']
  loading?: boolean; emptyText: string; loadingText: string }) {
  const present = useIsPresent()
  const animation = useOverlayMotion()
  return <Combobox.Positioner align="start" sideOffset={4} collisionPadding={8}
    className={cx(overlay.positioner, overlay.pickerPositioner)} inert={!present}>
    <Combobox.Popup className={cx(overlay.surface, overlay.options)} render={<motion.div {...animation} />}>
      {loading
        ? <Combobox.Status className={overlay.pickerFeedback}>{loadingText}</Combobox.Status>
        : <Combobox.Empty className={overlay.pickerFeedback}>{emptyText}</Combobox.Empty>}
      <Combobox.List>
        {(option: FieldOption) => <Combobox.Item key={option.value} value={option} disabled={option.disabled} className={overlay.option}>
          <Combobox.ItemIndicator className={overlay.optionIcon}><CheckIcon size={14} weight="bold" aria-hidden="true" /></Combobox.ItemIndicator>
          <span className={overlay.optionLabel}>{renderOption ? renderOption(option) : option.label}</span>
        </Combobox.Item>}
      </Combobox.List>
    </Combobox.Popup>
  </Combobox.Positioner>
}
