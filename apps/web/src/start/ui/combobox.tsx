import type { ComponentProps } from 'react'
import { Combobox } from '@base-ui/react/combobox'
import { AcrylicInput } from './controls'
import { StartSpinner } from './feedback'
import styles from './combobox.module.scss'

export type StartComboboxOption = { value: string; label: string; description?: string }

export function StartCombobox({ label, listLabel, query, onQueryChange, options, selected, onSelect, loading, status, inputProps }: {
  label: string; listLabel: string; query: string; onQueryChange: (query: string) => void
  options: readonly StartComboboxOption[]; selected?: string | null; onSelect: (option: StartComboboxOption) => void
  loading?: boolean; status?: string
  inputProps?: Omit<ComponentProps<typeof AcrylicInput>, 'value' | 'defaultValue' | 'onChange'>
}) {
  return <Combobox.Root<StartComboboxOption> inline open={options.length > 0} items={options} filter={null} autoHighlight
    value={options.find(option => option.value === selected) ?? null} inputValue={query}
    onInputValueChange={(value, event) => { if (event.reason === 'input-change' || event.reason === 'input-clear') onQueryChange(value) }}
    onValueChange={option => { if (option) onSelect(option) }} disabled={inputProps?.disabled}>
    <Combobox.Input aria-label={label} placeholder={label} aria-busy={loading} render={<AcrylicInput {...inputProps} />} className={styles.input} />
    <Combobox.List aria-label={listLabel} className={styles.list}>
      {(option: StartComboboxOption) => <Combobox.Item key={option.value} value={option} className={styles.option}>
        <span>{option.label}</span>{option.description && <small>{option.description}</small>}
      </Combobox.Item>}
    </Combobox.List>
    <Combobox.Status className={styles.status}>{loading && <StartSpinner size={13} />}{status}</Combobox.Status>
  </Combobox.Root>
}
