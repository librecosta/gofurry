import { useState } from 'react'
import { SlidersHorizontalIcon } from '@phosphor-icons/react/dist/ssr/SlidersHorizontal'
import { Button } from '../main/ui/actions'
import { Checkbox, FilterChip } from '../main/ui/choices'
import { Dialog, DialogClose } from '../main/ui/dialogs'
import { SelectField } from '../main/ui/picker-fields'
import type { Locale } from '../locale-path'
import { categoryCodes, operatingFilters, type OperatingFilter } from './contracts'
import { tagCodes, type Criteria, type Term } from './data'
import { categories, copy } from './messages'
import { operatingCopy } from './site-operating'
import styles from './directory.module.scss'

export type FilterDimension = 'category' | 'tags'
type Filters = Pick<Criteria, FilterDimension | 'operating_status'>

export function toggleFilter<F extends Filters>(filters: F, dimension: FilterDimension, code: string): F {
  const selected = filters[dimension]
  if (isDisabled(selected, code)) return filters
  return { ...filters, [dimension]: selected.includes(code) ? selected.filter(value => value !== code) : [...selected, code] }
}

function isDisabled(values: string[], code: string) {
  return values.length >= 8 && !values.includes(code)
}

type FilterProps = { filters: Filters; tags: Term[]; locale: Locale }

export function DirectoryFilters({ filters, tags, locale, onToggle, onOperating, onReset }: FilterProps & {
  onToggle: (dimension: FilterDimension, code: string) => void
  onOperating: (status?: OperatingFilter) => void
  onReset?: () => void
}) {
  const m = copy[locale]
  return <div className={styles.filterGroups}>
    <div className={styles.categoryFilters}>
      {onReset && <Button type="button" variant="ghost" size="compact" className={styles.resetFilter}
        disabled={!filters.category.length && !filters.tags.length && !filters.operating_status} onClick={onReset}>{m.reset}</Button>}
      <fieldset className={styles.filterGroup}>
        <legend>{m.categories}</legend>
        <div className={styles.categories}>
          {categoryCodes.map(code => <Checkbox key={code} label={categories[code][locale]}
            checked={filters.category.includes(code)} disabled={isDisabled(filters.category, code)}
            onCheckedChange={() => onToggle('category', code)} />)}
        </div>
      </fieldset>
    </div>
    <SelectField label={operatingCopy[locale].label} value={filters.operating_status ?? 'available'}
      options={operatingFilters.map(value => ({ value, label: operatingCopy[locale][value] }))}
      onValueChange={value => onOperating(operatingFilters.find(status => status !== 'available' && status === value))} />
    <fieldset className={styles.filterGroup}>
      <legend>{m.tags}</legend>
      <div className={styles.tags}>
        {tagCodes.map(code => <FilterChip key={code} label={tags.find(tag => tag.code === code)?.[locale] ?? code}
          selected={filters.tags.includes(code)} disabled={isDisabled(filters.tags, code)} onSelect={() => onToggle('tags', code)} />)}
      </div>
    </fieldset>
  </div>
}

export function DirectoryFilterDialog({ filters, tags, locale, onApply }: FilterProps & { onApply: (filters: Filters) => void }) {
  const m = copy[locale]
  const [draft, setDraft] = useState(filters)
  const active = filters.category.length + filters.tags.length + Number(Boolean(filters.operating_status))
  return <Dialog title={m.filters} description={m.filterHint} closeLabel={m.close} placement="bottom" size="wide"
    trigger={<Button variant="secondary" size="compact" onClick={() => setDraft(filters)}>
      <SlidersHorizontalIcon size={16} aria-hidden />{m.filters}{active ? ' (' + active + ')' : ''}
    </Button>}
    footer={<>
      <Button type="button" variant="ghost" size="compact" className={styles.dialogReset}
        disabled={!draft.category.length && !draft.tags.length && !draft.operating_status} onClick={() => setDraft({ category: [], tags: [] })}>{m.reset}</Button>
      <DialogClose render={<Button variant="secondary" size="compact" />}>{m.cancel}</DialogClose>
      <DialogClose render={<Button size="compact" onClick={() => onApply(draft)} />}>{m.apply}</DialogClose>
    </>}>
    <DirectoryFilters filters={draft} tags={tags} locale={locale}
      onOperating={operating_status => setDraft(value => ({ ...value, operating_status }))}
      onToggle={(dimension, code) => setDraft(value => toggleFilter(value, dimension, code))} />
  </Dialog>
}
