import { Select as Base } from '@base-ui/react/select'
import { CaretDownIcon } from '@phosphor-icons/react/dist/csr/CaretDown'
import { CheckIcon } from '@phosphor-icons/react/dist/csr/Check'
import { Fragment, type ReactElement, type Ref } from 'react'
import { useFormValue } from '../choices/useChoiceInput'
import { FloatingSurface, floatingPosition } from '../floating/FloatingSurface'
import compact from '../floating/Menu.module.scss'
import { FieldFrame, type FieldProps } from './FieldFrame'
import fields from './TextField.module.scss'
import styles from './Select.module.scss'

export type SelectOption = { value: string; label: string; icon?: ReactElement; disabled?: boolean }
export type SelectGroup = { label: string; options: readonly SelectOption[] }

export type SelectProps = FieldProps &
  Pick<
    Base.Root.Props<string>,
    | 'name'
    | 'form'
    | 'value'
    | 'defaultValue'
    | 'required'
    | 'disabled'
    | 'readOnly'
    | 'open'
    | 'defaultOpen'
    | 'onOpenChange'
  > & {
    options: readonly (SelectOption | SelectGroup)[]
    onValueChange?: (value: string) => void
    ref?: Ref<HTMLButtonElement>
    placeholder?: string
    size?: 'sm' | 'md'
    variant?: 'filled' | 'outline' | 'ghost'
    width?: 'fill' | 'content'
  }

function renderOption({ value, label, icon, disabled }: SelectOption) {
  return (
    <Base.Item className={compact.item} key={value} value={value} label={label} disabled={disabled}>
      {icon && (
        <span className={compact.icon} aria-hidden="true">
          {icon}
        </span>
      )}
      <Base.ItemText className={compact.text}>{label}</Base.ItemText>
      <span className={compact.check} aria-hidden="true">
        <CheckIcon />
      </span>
    </Base.Item>
  )
}

export function Select({
  options,
  value,
  defaultValue,
  onValueChange,
  ref,
  name,
  form,
  required,
  disabled,
  readOnly,
  open,
  defaultOpen,
  onOpenChange,
  placeholder,
  size = 'md',
  variant = 'filled',
  width = variant === 'ghost' ? 'content' : 'fill',
  className,
  ...frame
}: SelectProps) {
  const state = useFormValue<string | null, HTMLButtonElement>(value, defaultValue ?? null, form, ref)
  const items = options.flatMap(entry => ('options' in entry ? entry.options : [entry]))
  // A temporarily missing option is neither displayed nor submitted. Keep its caller-owned key.
  const selected = items.find(item => item.value === state.current)
  const content = width === 'content'
  const locked = disabled || readOnly
  return (
    <FieldFrame
      {...frame}
      required={required}
      className={[content ? styles.content : styles.fill, className].filter(Boolean).join(' ')}
    >
      {control => (
        <div className={fields.field} data-size={size}>
          <Base.Root<string>
            items={items}
            modal={false}
            value={selected?.value ?? null}
            onValueChange={next => {
              if (next === null || next === selected?.value || locked) return
              state.update?.(next)
              onValueChange?.(next)
            }}
            // Base serializes null and '' identically. Omit only a missing selection
            // from FormData and let the native input require a choice until one exists.
            name={selected ? name : undefined}
            form={form}
            required={required && !selected}
            disabled={disabled}
            readOnly={readOnly}
            open={open === undefined ? undefined : open && !locked}
            defaultOpen={defaultOpen && !locked}
            onOpenChange={(next, details) => {
              if (next && locked) return details.cancel()
              onOpenChange?.(next, details)
            }}
          >
            <Base.Trigger
              {...control}
              ref={state.root}
              className={fields.control + ' ' + styles.trigger}
              data-variant={variant}
              data-invalid={String(control['aria-invalid']) === 'true' || undefined}
              aria-required={required || undefined}
              data-placeholder={selected ? undefined : ''}
            >
              {content && (
                <span className={styles.measure} aria-hidden="true">
                  <span>{placeholder}</span>
                  {items.map(item => (
                    <span key={item.value} data-icon={!!item.icon || undefined}>
                      {item.label}
                    </span>
                  ))}
                </span>
              )}
              <Base.Value className={styles.value} data-placeholder={selected ? undefined : ''}>
                {selected?.icon && <span aria-hidden="true">{selected.icon}</span>}
                <span className={styles.text}>{selected ? selected.label : placeholder}</span>
              </Base.Value>
              <Base.Icon className={styles.caret}>
                <CaretDownIcon aria-hidden="true" />
              </Base.Icon>
            </Base.Trigger>
            <Base.Portal data-workspace-design="">
              <Base.Positioner {...floatingPosition} align="start" alignItemWithTrigger={false}>
                <Base.Popup
                  render={<FloatingSurface />}
                  className={compact.panel + ' ' + styles.popup}
                  aria-label={control['aria-label'] ?? frame.label}
                  aria-labelledby={control['aria-labelledby']}
                >
                  {options
                    .filter(entry => !('options' in entry) || entry.options.length)
                    .map((entry, index) =>
                      'options' in entry ? (
                        <Fragment key={entry.options[0].value}>
                          {index > 0 && <Base.Separator className={compact.separator} />}
                          <Base.Group>
                            <Base.GroupLabel className={compact.label}>{entry.label}</Base.GroupLabel>
                            {entry.options.map(renderOption)}
                          </Base.Group>
                        </Fragment>
                      ) : (
                        renderOption(entry)
                      ),
                    )}
                </Base.Popup>
              </Base.Positioner>
            </Base.Portal>
          </Base.Root>
        </div>
      )}
    </FieldFrame>
  )
}
