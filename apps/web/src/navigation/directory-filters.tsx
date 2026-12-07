import { useState } from 'react'
import { SlidersHorizontalIcon } from '@phosphor-icons/react/dist/ssr/SlidersHorizontal'
import { Button } from '../main/ui/actions'
import { Checkbox, FilterChip } from '../main/ui/choices'
import { Dialog, DialogClose } from '../main/ui/dialogs'
import type { Locale } from '../locale-path'
import { categoryCodes } from './contracts'
import { tagCodes, type Criteria, type Term } from './data'
import { categories, copy } from './messages'
import { categoryPalettes } from './palettes'
import styles from './directory.module.scss'

type Filters = Pick<Criteria, 'category' | 'tags'>
export type FilterDimension = keyof Filters

export function toggleFilter<F extends Filters>(filters: F, dimension: FilterDimension, code: string): F {
  const selected = filters[dimension]
  if (isDisabled(selected, code)) return filters
  return { ...filters, [dimension]: selected.includes(code) ? selected.filter(value => value !== code) : [...selected, code] }
}

function isDisabled(values: string[], code: string) {
  return values.length >= 8 && !values.includes(code)
}

type FilterProps = { filters: Filters; tags: Term[]; locale: Locale }

export function DirectoryFilters({ filters, tags, locale, onToggle, onReset }: FilterProps & {
  onToggle: (dimension: FilterDimension, code: string) => void
  onReset?: () => void
}) {
  const m = copy[locale]
  return <div className={styles.filterGroups}>
    <div className={styles.categoryFilters}>
      {onReset && <Button type="button" variant="ghost" size="compact" className={styles.resetFilter}
        disabled={!filters.category.length && !filters.tags.length} onClick={onReset}>{m.reset}</Button>}
      <fieldset className={styles.filterGroup}>
        <legend>{m.categories}</legend>
        <div className={styles.categories}>
          {categoryCodes.map(code => <Checkbox key={code} label={<span className={styles.categoryLabel}>
            <span className={styles.categoryDot} style={{ background: 'var(--category-' + categoryPalettes[code] + '-text)' }} aria-hidden />
            {categories[code][locale]}
          </span>} checked={filters.category.includes(code)} disabled={isDisabled(filters.category, code)}
            onCheckedChange={() => onToggle('category', code)} />)}
        </div>
      </fieldset>
    </div>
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
  const active = filters.category.length + filters.tags.length
  return <Dialog title={m.filters} description={m.filterHint} closeLabel={m.close} placement="bottom" size="wide"
    trigger={<Button variant="secondary" size="compact" onClick={() => setDraft(filters)}>
      <SlidersHorizontalIcon size={16} aria-hidden />{m.filters}{active ? ' (' + active + ')' : ''}
    </Button>}
    footer={<>
      <Button type="button" variant="ghost" size="compact" className={styles.dialogReset}
        disabled={!draft.category.length && !draft.tags.length} onClick={() => setDraft({ category: [], tags: [] })}>{m.reset}</Button>
      <DialogClose render={<Button variant="secondary" size="compact" />}>{m.cancel}</DialogClose>
      <DialogClose render={<Button size="compact" onClick={() => onApply(draft)} />}>{m.apply}</DialogClose>
    </>}>
    <DirectoryFilters filters={draft} tags={tags} locale={locale}
      onToggle={(dimension, code) => setDraft(value => toggleFilter(value, dimension, code))} />
  </Dialog>
}
